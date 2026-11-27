"""Render version-local Riot spell calculations without a live champion.

Numbers stay numbers; level/stat scaling stays a formula. Unknown data is an
error, never a zero. BIN names use FNV-1a, independently of RST's XXH3 names.
"""
import html
import re


def fnv(name):
    value = 2166136261
    for byte in name.lower().encode():
        value = ((value ^ byte) * 16777619) & 0xffffffff
    return '{%08x}' % value


def lookup(table, name):
    return table.get(name.lower(), table.get(fnv(name)))


def num(value):
    # The source contains float32 tails, not extra tooltip precision.
    return f'{float(f"{value:.6g}"):.5f}'.rstrip('0').rstrip('.') or '0'


def mul(a, b):
    if a == 1: return b
    if b == 1: return a
    if a == 0 or b == 0: return 0
    if isinstance(a, (int, float)) and isinstance(b, (int, float)): return a*b
    return ('mul', a, b)


def add(parts):
    parts = [p for p in parts if p != 0]
    if not parts: return 0
    if all(isinstance(p, (int, float)) for p in parts): return sum(parts)
    return parts[0] if len(parts) == 1 else ('add', *parts)


def display(expr, factor=1, percent=False):
    if isinstance(expr, (int, float)):
        return num(expr*factor) + ('%' if percent else '')
    kind, *args = expr
    if kind == 'split':
        return '近战 ' + display(args[0], factor, percent) + ' / 远程 ' + display(args[1], factor, percent)
    if kind == 'mul':
        a, b = args
        if isinstance(a, (int, float)): return display(b, factor*a, percent)
        if isinstance(b, (int, float)): return display(a, factor*b, percent)
        text = '（' + display(a) + '） × （' + display(b) + '）'
        return (num(factor)+' × ' if factor != 1 else '') + text + ('%' if percent else '')
    if kind == 'stat':
        text = num(factor*100) + '%' + args[0]
        return ('（'+num(factor)+' × '+args[0]+'）%') if percent else text
    if kind == 'count':
        return (num(factor)+' × ' if factor != 1 else '') + args[0]
    if kind == 'level':
        start, end, beyond, progression = args
        suffix = '（1～18级' + ('，按属性成长曲线' if progression else '') + ('；18级后继续成长' if beyond else '') + '）'
        return num(start*factor) + '～' + num(end*factor) + ('%' if percent else '') + suffix
    if kind == 'tiers':
        return ' / '.join(num(v*factor)+('%' if percent else '')+'（'+label+'）' for label,v in args[0])
    if kind == 'add':
        if percent:
            def scalar(p):
                if isinstance(p, tuple) and p[0] == 'stat': return num(factor)+' × '+p[1]
                if isinstance(p, tuple) and p[0] == 'mul' and isinstance(p[1], (int,float)) and isinstance(p[2], tuple) and p[2][0] == 'stat':
                    return num(factor*p[1])+' × '+p[2][1]
                return display(p, factor)
            return '（'+' + '.join(scalar(p) for p in args)+'）%'
        return ' + '.join(display(p, factor) for p in args)
    if kind == 'text': return args[0]
    raise ValueError('Unsupported expression: '+kind)


STATS = {0:'法术强度',1:'护甲',2:'攻击力',3:'攻击力百分比',4:'攻击速度',6:'魔法抗性',
         7:'移动速度',8:'暴击几率',9:'暴击伤害倍率',10:'冷却缩减',11:'技能急速',
         12:'最大生命值',18:'生命偷取',19:'法术吸血',20:'全能吸血',22:'法术穿透',
         23:'法术穿透百分比',26:'护甲穿透',27:'护甲穿透百分比',29:'穿甲',
         30:'韧性',31:'攻击距离',32:'生命回复',33:'法力回复',34:'治疗和护盾强度'}


class Resolver:
    def __init__(self, spell, row, data, text):
        self.spell, self.row, self.data, self.text = spell, row, data, text
        self.values = {str(v.get('name',v.get('mName',''))).lower():v.get('values',v.get('mValues')) for v in spell.get('DataValues',[])}
        self.calcs = {k.lower():v for k,v in spell.get('mSpellCalculations',{}).items()}
        for table in [self.values,self.calcs]:
            table.update({fnv(k):v for k,v in list(table.items()) if not k.startswith('{')})
        quest_ref = row.get('QuestData') or row.get('{3ed971bd}') or {}
        quest_key = quest_ref.get('Quest',quest_ref.get(fnv('Quest')))
        self.quest = data.get(quest_key,{})
        if quest_key and not self.quest:
            self.quest = next((v for k,v in data.items() if fnv(k)==quest_key),{})
        self.milestones = [v['{7fec0982}'] for v in self.quest.get('Milestones',[]) if '{7fec0982}' in v]
        self.issues = []

    def value(self, key):
        values = lookup(self.values, key)
        if values is None: raise ValueError('Missing value '+key)
        if len(set(values)) == 1: return values[0]
        # Spell ranks are not champion levels. Retain their sequence explicitly.
        active = values[1:]
        return ('tiers', [(str(i+1)+'阶', v) for i,v in enumerate(active)])

    def calc(self, name, seen=()):
        if name.lower() in seen: raise ValueError('Calculation cycle '+name)
        part = lookup(self.calcs, name)
        if part is None: return self.value(name), False
        return self.part(part, seen+(name.lower(),)), part.get('mDisplayAsPercent',False)

    def stat(self, part):
        if part.get('UseNewStats'): raise ValueError('New stats need explicit mapping')
        stat = STATS.get(part.get('mStat',0))
        if stat is None: raise ValueError('Unknown stat '+str(part.get('mStat')))
        formula = part.get('mStatFormula',0)
        if formula: stat = {1:'基础',2:'额外'}[formula]+stat.removeprefix('最大')
        if part.get('UseTargetStats'): stat = '目标'+stat
        return ('stat',stat)

    def part(self, p, seen=()):
        kind = p['__type']
        if kind in ('GameCalculation','{e9a3c91d}','GameCalculationWithRangedSplit'):
            base = add([self.part(v,seen) for v in p.get('mFormulaParts',[])])
            if p.get('mMultiplier'): base = mul(base,self.part(p['mMultiplier'],seen))
            if p.get('mRangedMultiplier'): return ('split',base,mul(base,self.part(p['mRangedMultiplier'],seen)))
            return base
        if kind == 'GameCalculationModified':
            base = self.calc(p['mModifiedGameCalculation'],seen)[0]
            return mul(base,self.part(p['mMultiplier'],seen)) if p.get('mMultiplier') else base
        if kind == 'NumberCalculationPart': return p.get('mNumber',0)
        if kind == 'NamedDataValueCalculationPart': return self.value(p['mDataValue'])
        if kind == 'StatByNamedDataValueCalculationPart': return mul(self.value(p['mDataValue']),self.stat(p))
        if kind == 'StatByCoefficientCalculationPart': return mul(p.get('mCoefficient',0),self.stat(p))
        if kind in ('BuffCounterByCoefficientCalculationPart','BuffCounterByNamedDataValueCalculationPart'):
            label = '累计层数'
            if self.row['AugmentNameId']=='PoroCharge_Active': label = '投喂魄罗数量'
            if self.row['AugmentNameId']=='BurstingTeeth': label = '拾取牙齿数量'
            coefficient = self.value(p['mDataValue']) if 'mDataValue' in p else p.get('mCoefficient',0)
            return mul(coefficient,('count',label))
        if kind in ('{2b25a73a}','AbilityResourceByNamedDataValueCalculationPart','AbilityResourceByCoefficientCalculationPart'):
            resource = p.get('AbilityResource',p.get('mAbilityResource',0))
            if resource != 0: raise ValueError('Unknown resource '+str(resource))
            coefficient = self.value(p['DataValue']) if 'DataValue' in p else p.get('mCoefficient',0)
            return mul(coefficient,('stat','最大法力值'))
        if kind == 'ByCharLevelInterpolationCalculationPart':
            return ('level',p.get('mStartValue',0),p.get('mEndValue',0),p.get('mScalePastDefaultMaxLevel',True),p.get('mScaleByStatProgressionMultiplier',False))
        if kind == '{ee18a47b}':
            return ('level',self.value(p.get('StartDataValue',p.get(fnv('StartDataValue')))),self.value(p.get('EndDataValue',p.get(fnv('EndDataValue')))),p.get('mScalePastDefaultMaxLevel',True),False)
        if kind == 'ByCharLevelBreakpointsCalculationPart':
            current, step = p.get('mLevel1Value',0),p.get('mInitialBonusPerLevel',0)
            breaks = {b['mLevel']:b for b in p.get('mBreakpoints',[])}
            values = []
            for level in range(1,19):
                b = breaks.get(level,{})
                step = b.get('mBonusPerLevelAtAndAfter',step)
                if level>1: current += step
                current += b.get('mAdditionalBonusAtThisLevel',0)
                values.append(current)
            groups=[]
            for i,v in enumerate(values):
                if i and v==values[i-1]: groups[-1][1]=i+1
                else: groups.append([i+1,i+1,v])
            return ('tiers',[(str(a)+'级' if a==b else f'{a}～{b}级',v) for a,b,v in groups])
        if kind == 'ProductOfSubPartsCalculationPart': return mul(self.part(p['mPart1'],seen),self.part(p['mPart2'],seen))
        if kind == 'SumOfSubPartsCalculationPart': return add([self.part(x,seen) for x in p['mSubparts']])
        if kind in ('{f3cbe7b2}','SpellCalculationCalculationPart'): return self.calc(p['mSpellCalculationKey'],seen)[0]
        raise ValueError('Unsupported '+kind)

    def token(self, raw, following_percent=False):
        match = re.fullmatch(r'([\w.]+)(?:\*(-?[\d.]+))?',raw)
        if not match: raise ValueError('Unknown token '+raw)
        key,mult = match.groups()
        if key.lower() in ('spell1keybind','spell2keybind','spell3keybind'):
            return {'spell1keybind':'Q','spell2keybind':'W','spell3keybind':'E'}[key.lower()]
        if key.lower() == 'minionamp' and lookup(self.values,key) is None:
            # A short-lived localization rename preceded the spell rename.
            vals = [self.value('Minion'+s+'Increase') for s in ['Size','Health','Damage']]
            if len(set(vals)) != 1: raise ValueError('Different summon modifiers')
            return display(vals[0],float(mult or 1),following_percent).removesuffix('%')
        if key.lower() == 'questrequirement' and self.milestones:
            return num(self.milestones[0])
        expression, percent = self.calc(key)
        # Tooltip-display multipliers are rounded by the game. Prefer the
        # exact ranged/melee spell constants when provided by this same spell.
        if key.lower() == 'rangeincrease' and lookup(self.values,'MeleeRangeIncrease') is not None:
            expression = ('split',self.value('MeleeRangeIncrease'),self.value('RangedRangeIncrease'))
        factor = float(mult or 1) * (100 if percent else 1)
        result = display(expression,factor,percent or following_percent)
        if following_percent: result = result.removesuffix('%')
        return result

    def expand(self, raw, seen=()):
        raw = re.sub(r'【\s*\{\{\s*SpellName\s*\}\}\s*】技能','被强化的技能',raw,flags=re.I)
        def localized(m):
            key = m[1].strip()
            if key.lower()=='spellname': return '被强化的技能'
            if key.lower() in seen: raise ValueError('Localization cycle '+key)
            # State-specific quest tooltips are expanded as all documented
            # stages rather than assuming the reader already completed them.
            if re.search(r'@f\d+@',key):
                variants=[]
                for n in range(8):
                    v=self.text(re.sub(r'@f\d+@',str(n),key))
                    if v and v not in variants: variants.append(v)
                if not variants: raise ValueError('Missing stage '+key)
                return '\n'.join(self.expand(v,seen+(key.lower(),)) for v in variants)
            value = self.text(key)
            if not value: raise ValueError('Missing localization '+key)
            return self.expand(value,seen+(key.lower(),))
        return re.sub(r'\{\{([^{}]+)\}\}',localized,raw)

    def render(self, raw):
        raw = self.expand(raw)
        raw = re.sub(r'<flavorText>.*?</flavorText>','',raw,flags=re.I|re.S)
        raw = re.sub(r'<br\s*/?>','\n',raw,flags=re.I)
        raw = html.unescape(re.sub(r'<[^>]*>|%i:[^%]+%','',raw))
        key = self.row['AugmentNameId'].lower()
        # A few tooltips embed live totals in the main sentence. Keep their
        # independently documented base calculation and its surrounding rules.
        if key == 'aram_adapt': raw = raw.replace('@f2@','@APAmpCalcTooltip@')
        if key == 'darkwind': raw = raw.replace('并治疗你@f3@生命值','并对你进行治疗')
        if key == 'aram_rabblerousing': raw = raw.replace('回复@f1@生命值','回复生命值')
        if key == 'burstingteeth': raw = raw.replace('你的@f1@颗牙齿藏品目前给予你','拾取牙齿累计提供')
        if key == 'thirdtimestheharm': raw = raw.replace('@f2@','（@Calc_Damage_Per_Stack@ × 累计层数）')
        # Match only runtime score counters, not cooldown/rule paragraphs.
        lines=[]
        for line in raw.splitlines():
            # Aggregate in-match score lines are not reference rules, including
            # counters exposed as a named calculation instead of an f-slot.
            if re.match(r'\s*(?:当前|总生命值获取|任务层级完成度)[^。]*[：:]',line): continue
            line = re.sub(r'[（(](?:当前[：:]\s*)?@f\d+(?:\.\d+)?@[^）)]*[）)]','',line)
            # A progress fraction contains a live numerator and a static goal.
            line = re.sub(r'@f\d+(?:\.\d+)?@\s*/\s*(?=@[A-Za-z])','',line)
            if re.search(r'@(?:f\d+(?:\.\d+)?(?:\*-?[\d.]+)?|QuestProgress)@',line,re.I):
                if (re.match(r'\s*(?:已|当前|你已|你目前|你当前|总计|总共|伤害总)',line)
                    or (re.search(r'[：:]\s*[+]?\s*@f\d|^\s*\+\s*@f\d',line) and not re.match(r'\s*任务',line))): continue
            line = re.sub(r'@([^@]+)@(%)?',lambda m:self.token(m[1],bool(m[2]))+('%' if m[2] else ''),line)
            line = re.sub(r'\s+',' ',line).strip()
            if line and (not lines or line != lines[-1]): lines.append(line)
        return '\n\n'.join(lines)

    def description(self):
        detail = self.text(self.row.get('AugmentTooltipTra',''))
        summary = self.text(self.row.get('DescriptionTra',''))
        key = self.row['AugmentNameId'].lower()
        # These quests adjust their required hits using the selected skill's
        # cooldown. Milestones in ModesQuestData are initialization values,
        # not a universal hit requirement. Publish the fixed reward instead.
        if key == 'specializedempowerment':
            return self.render('任务：用被强化的技能命中敌方英雄。\n\n奖励：完成任务后，永久提升该技能 @DamageAmpReward@% 伤害。')
        if key == 'aram_specializedrecursion':
            return self.render('任务：用被强化的技能命中敌方英雄。\n\n奖励：每完成一阶段，该技能获得 @AbilityHasteReward@ 技能急速，最多 @MaxAbilityHasteReward@。')
        if key == 'pressurecooker' and len(self.milestones) in (2,3):
            # Stage selectors mix live counters with contradictory abbreviated
            # prose. Use their actual same-patch damage calculations and goals.
            goals = '、'.join(num(n) for n in self.milestones)
            raw = '每秒对附近敌方英雄施加一层可无限叠加的灼烧，每层持续 @BleedDuration@ 秒，每秒造成 @BleedDamageTooltip@ 魔法伤害。'
            raw += '\n\n任务：累计对敌方英雄造成 '+goals+' 灼烧伤害，依次完成各阶段。'
            raw += '\n\n阶段一：扩大灼烧范围。\n\n阶段二：每层每秒伤害提升至 @BleedDamageTooltip2@。'
            if len(self.milestones)==3: raw += '\n\n阶段三：回复相当于所造成灼烧伤害 @BurnVamp*100@% 的生命值。'
            return self.render(raw)
        for label,raw in [('detail',detail),('summary',summary)]:
            if not raw: continue
            try:
                result = self.render(raw)
                if label == 'summary':
                    # A live-only variable in one sentence must not discard
                    # unrelated static cooldowns, conversions or passive rules.
                    try: expanded = self.expand(detail)
                    except ValueError: expanded = ''
                    for paragraph in re.split(r'(?:<br\s*/?>\s*){2,}|\n',expanded,flags=re.I):
                        try: extra = self.render(paragraph)
                        except ValueError: continue
                        if extra and extra not in result and '任务已完成' not in extra:
                            result += '\n\n'+extra
                return result
            except ValueError as error: self.issues.append(label+': '+str(error))
        raise ValueError(self.row['AugmentNameId']+': '+'; '.join(self.issues))
