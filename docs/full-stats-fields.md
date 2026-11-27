# SGP 完整结算字段审计与接口约定

审计日期：2026-11-26。本文只记录字段名、类型和聚合计数，不包含玩家身份、个人字段值、令牌或原始响应。

## 审计范围

- 48 个历史页面，其中 1 个空页，共 933 场唯一对局、9,330 名参与者。
- 对局顶层 18 个字段，玩家顶层 156 个字段；challenges 中累计 126 个键，missions 中累计 188 个键。
- 原始单玩家紧凑 UTF-8 JSON 的最小、中位、最大体积为 10,739 / 11,284 / 14,220 字节。玩家结构最大深度为 6，对局结构为 8。
- 已有核心统计、装备和强化无缺项；10 名参与者六个强化槽均为 0，表示已知没有强化。
- 最终投影后，单玩家 details 最大 13,937 字节，完整一局上传最大 132,044 字节。933 场的获准源字段及嵌套内容逐项与保存投影比较一致；只排除上述内部身份和处罚字段。
- challenges.killParticipation 有 9,310 条有效值，范围 0–1，另有 20 名参与者缺失；这些缺失保持未知，不纳入对应对局的参团比较。
- 比赛、玩家与嵌套字段的出现次数见后表。某字段未出现在所有旧版本中不代表该字段应填 0。

## 保存范围与边界

MatchUpload 和每名 Participant 保留既有字段，分别增加 detail_version 与 details。当前 detail_version=1，schema_version 继续为 2。详情字段保留 SGP 原始 camelCase 名称。完整投影已执行与每个可选字段都有值是两回事：缺失顶层字段以 null 返回，嵌套缺失字段也应按未知处理。0、false、空字符串和空数组是源端已知值，不等于缺失。

保留公开结算相关的玩家名字、队伍、英雄等级与经验、召唤师技能、符文、装备、强化、多杀、输出分项、承伤分项、减伤、经济、治疗及友军护盾、补刀、视野、控制、死亡与存活时长、建筑和目标、AFK 与正常投降信息，以及 challenges、missions 和团队目标结构。召唤师技能 ID 的实际字段是 spell1Id / spell2Id；summoner1Casts / summoner2Casts 是使用次数。

不在 details 重复保存 puuid，不保存 summonerId、accountId、tournamentCode、凭据或其他内部账号标识。PlayerBehavior、eligibleForProgression、IGNB 内部违规归因及 wasSevereTransgressor / wasPremade* 处罚关联标志被排除。下方审计表包括这些源字段是为了交代来源，不能把出现记录误认为保存许可。游戏内公开名字与 profileIcon、summonerLevel 可以保存。

每个 details 对象限制 64 KiB、最大递归深度 8、最多 4,096 个节点；对象最多 512 个键，数组最多 256 项。键名为有界英文数字下划线，递归拒绝 token/password/secret/authorization/encryption/accountId/summonerId/puuid/email/ipAddress 类字段。challenges 与 missions 只接受数字、数字数组或 null。HTTP 批次原有 2 MiB 限制继续保留。

所有重复的核心统计、装备/强化槽、队列、模式、地图和开局时间都须与既有标准字段一致。保存采用递归只补全：已有非空值与新已知值矛盾时整局事务回滚；旧值不会被 null 擦除。数组保留顺序与已知空数组语义。detail_version 不参与既有元数据指纹，不改变对局身份。

## 回填与接口

增量迁移 003_settlement_details.sql 为 matches 增加 detail_version、details，为 match_participants 增加 detail_version。玩家详情随 payload JSONB 保存。已经完成核心统计、但比赛或任一玩家 detail_version<1 的记录，在 sync/diff 中返回 reason=details_upgrade。旧版数据不会因为已标记 data_complete 就跳过本次扩展；可选字段仍未知不会触发永久重复回填。

MatchDetail 顶层 details 包含 teams、gameName、endOfGameResult、原始开始/结束时间和其他已审计比赛元信息。teams 为数组，元素包含 teamId、win、bans 与 objectives；objectives 按目标种类保存 first/kills。participants 数组中的 details 是已展平的玩家统计，当前 SGP 来源不存在 LCU 的 stats/timeline 包装层。

Profile 保留现有原始均值、favorite_champion 和 radar，并增加完整场数榜 champions。两处英雄对象结构为 {champion_id,games,wins,decided_games,latest_match}。favorite_champion 是当前账号、队列、版本筛选下使用场数最多的英雄；同次数按最近对局降序、champion_id 升序打破平局，无比赛时为 null。champions 返回所有已使用英雄，不截取列表前 20 场；空范围返回 []。

radar={version:1,method:"same_match_midrank_percentile",scale:100,official:false,description,dimensions:[...] }。每个维度包含 key、中文 label、score、samples、raw_mean、raw_unit、source_fields。score 和 raw_mean 无有效样本时为 null，不填 0。

## 六维同局百分位

六个 key 为 damage、taken、participation、gold、healing_shielding、control。分别使用每分钟英雄伤害、每分钟承伤、challenges.killParticipation × 100、每分钟金币、每分钟友军治疗加友军护盾、每分钟对英雄控制秒数。治疗维度不把治疗自己算成对友军贡献。

每局仅在该维度 10 名玩家都有有效值时计入。本人分数 =（其他 9 人中低于本人值的人数 + 与本人同值人数的一半）÷ 9 × 100，再对有效对局等权平均。全员相同为 50，唯一最高为 100，唯一最低为 0。samples 为该维度有效对局数，raw_mean 为同一有效样本上的本人原值均值。数据不足时整维度为 null；不会把只有本人的对局当成可比较数据。

这不是官方评分、段位预测或英雄强度排行，承伤和治疗等指标也不意味着越高一定越好。查询先校验账号归属、区服、队列和版本，只从数据库流式取六个标量；内存只保留一场十人的比较值。

### 雷达查询的存储投影

真实 9,330 人数据上的执行计划发现，逐次访问压缩 JSONB 的四种扩展统计会反复解压大对象，曾导致查询接近 10 秒。增量迁移 004_radar_scalar_projection.sql 增加四个可空派生列：kill_participation、healing_to_teammates、shielding_to_teammates、crowd_control_seconds。已有 JSONB 只进行一次投影回填，完整原始结算详情保持不变；后续上传在冲突检查和只补全合并之后，同事务更新这些派生列。Profile 雷达查询直接读取数值列，不再提取大 JSONB；缺失仍为 SQL NULL，源端明确零值保留为 0。

## 对局顶层字段

| 字段 | 类型 | 出现对局数 | null 数 |
| --- | --- | ---: | ---: |
| `endOfGameResult` | string | 933 | 0 |
| `gameCreation` | integer | 933 | 0 |
| `gameDuration` | integer | 933 | 0 |
| `gameEndTimestamp` | integer | 933 | 0 |
| `gameId` | integer | 933 | 0 |
| `gameMode` | string | 933 | 0 |
| `gameModeMutators` | array | 933 | 0 |
| `gameName` | string | 933 | 0 |
| `gameStartTimestamp` | integer | 933 | 0 |
| `gameType` | string | 933 | 0 |
| `gameVersion` | string | 933 | 0 |
| `mapId` | integer | 933 | 0 |
| `participants` | array | 933 | 0 |
| `platformId` | string | 933 | 0 |
| `queueId` | integer | 933 | 0 |
| `seasonId` | integer | 933 | 0 |
| `teams` | array | 933 | 0 |
| `tournamentCode` | string | 933 | 0 |

## 玩家顶层字段

| 字段 | 类型 | 出现玩家数 | null 数 |
| --- | --- | ---: | ---: |
| `PlayerBehavior` | object | 5730 | 0 |
| `PlayerScore0` | number | 9330 | 0 |
| `PlayerScore1` | number | 9330 | 0 |
| `PlayerScore10` | number | 9330 | 0 |
| `PlayerScore11` | number | 9330 | 0 |
| `PlayerScore2` | number | 9330 | 0 |
| `PlayerScore3` | number | 9330 | 0 |
| `PlayerScore4` | number | 9330 | 0 |
| `PlayerScore5` | number | 9330 | 0 |
| `PlayerScore6` | number | 9330 | 0 |
| `PlayerScore7` | number | 9330 | 0 |
| `PlayerScore8` | number | 9330 | 0 |
| `PlayerScore9` | number | 9330 | 0 |
| `allInPings` | integer | 9330 | 0 |
| `assistMePings` | integer | 9330 | 0 |
| `assists` | integer | 9330 | 0 |
| `baronKills` | integer | 9330 | 0 |
| `basicPings` | integer | 9330 | 0 |
| `causedGameEndFromIGNBSurrender` | boolean | 5160 | 0 |
| `challenges` | object | 9330 | 0 |
| `champExperience` | integer | 9330 | 0 |
| `champLevel` | integer | 9330 | 0 |
| `championId` | integer | 9330 | 0 |
| `championName` | string | 9330 | 0 |
| `championTransform` | integer | 9330 | 0 |
| `commandPings` | integer | 9330 | 0 |
| `consumablesPurchased` | integer | 9330 | 0 |
| `damageDealtToBuildings` | integer | 9330 | 0 |
| `damageDealtToEpicMonsters` | integer | 9330 | 0 |
| `damageDealtToObjectives` | integer | 9330 | 0 |
| `damageDealtToTurrets` | integer | 9330 | 0 |
| `damageSelfMitigated` | integer | 9330 | 0 |
| `dangerPings` | integer | 9330 | 0 |
| `deaths` | integer | 9330 | 0 |
| `detectorWardsPlaced` | integer | 9330 | 0 |
| `doubleKills` | integer | 9330 | 0 |
| `dragonKills` | integer | 9330 | 0 |
| `eligibleForProgression` | boolean | 9330 | 0 |
| `enemyMissingPings` | integer | 9330 | 0 |
| `enemyVisionPings` | integer | 9330 | 0 |
| `firstBloodAssist` | boolean | 9330 | 0 |
| `firstBloodKill` | boolean | 9330 | 0 |
| `firstTowerAssist` | boolean | 9330 | 0 |
| `firstTowerKill` | boolean | 9330 | 0 |
| `gameEndedInEarlySurrender` | boolean | 9330 | 0 |
| `gameEndedInIGNBSurrender` | boolean | 5220 | 0 |
| `gameEndedInSurrender` | boolean | 9330 | 0 |
| `getBackPings` | integer | 9330 | 0 |
| `goldEarned` | integer | 9330 | 0 |
| `goldSpent` | integer | 9330 | 0 |
| `holdPings` | integer | 9330 | 0 |
| `individualPosition` | string | 9330 | 0 |
| `inhibitorKills` | integer | 9330 | 0 |
| `inhibitorTakedowns` | integer | 9330 | 0 |
| `inhibitorsLost` | integer | 9330 | 0 |
| `item0` | integer | 9330 | 0 |
| `item1` | integer | 9330 | 0 |
| `item2` | integer | 9330 | 0 |
| `item3` | integer | 9330 | 0 |
| `item4` | integer | 9330 | 0 |
| `item5` | integer | 9330 | 0 |
| `item6` | integer | 9330 | 0 |
| `itemsPurchased` | integer | 9330 | 0 |
| `killingSprees` | integer | 9330 | 0 |
| `kills` | integer | 9330 | 0 |
| `lane` | string | 9330 | 0 |
| `largestCriticalStrike` | integer | 9330 | 0 |
| `largestKillingSpree` | integer | 9330 | 0 |
| `largestMultiKill` | integer | 9330 | 0 |
| `longestTimeSpentLiving` | integer | 9330 | 0 |
| `magicDamageDealt` | integer | 9330 | 0 |
| `magicDamageDealtToChampions` | integer | 9330 | 0 |
| `magicDamageTaken` | integer | 9330 | 0 |
| `missions` | object | 9330 | 0 |
| `needVisionPings` | integer | 9330 | 0 |
| `neutralMinionsKilled` | integer | 9330 | 0 |
| `nexusKills` | integer | 9330 | 0 |
| `nexusLost` | integer | 9330 | 0 |
| `nexusTakedowns` | integer | 9330 | 0 |
| `objectivesStolen` | integer | 9330 | 0 |
| `objectivesStolenAssists` | integer | 9330 | 0 |
| `onMyWayPings` | integer | 9330 | 0 |
| `participantId` | integer | 9330 | 0 |
| `pentaKills` | integer | 9330 | 0 |
| `perks` | object | 9330 | 0 |
| `physicalDamageDealt` | integer | 9330 | 0 |
| `physicalDamageDealtToChampions` | integer | 9330 | 0 |
| `physicalDamageTaken` | integer | 9330 | 0 |
| `placement` | integer | 9330 | 0 |
| `playerAugment1` | integer | 9330 | 0 |
| `playerAugment2` | integer | 9330 | 0 |
| `playerAugment3` | integer | 9330 | 0 |
| `playerAugment4` | integer | 9330 | 0 |
| `playerAugment5` | integer | 9330 | 0 |
| `playerAugment6` | integer | 9330 | 0 |
| `playerSubteamId` | integer | 9330 | 0 |
| `positionAssignedByMatchmaking` | string | 4740 | 0 |
| `profileIcon` | integer | 9330 | 0 |
| `pushPings` | integer | 9330 | 0 |
| `puuid` | string | 9330 | 0 |
| `quadraKills` | integer | 9330 | 0 |
| `retreatPings` | integer | 9330 | 0 |
| `riotIdGameName` | string | 9330 | 0 |
| `riotIdTagline` | string | 9330 | 0 |
| `role` | string | 9330 | 0 |
| `roleBoundItem` | integer | 7870 | 0 |
| `selectedRolePreferences` | string | 4740 | 0 |
| `sightWardsBoughtInGame` | integer | 9330 | 0 |
| `spell1Casts` | integer | 9330 | 0 |
| `spell1Id` | integer | 9330 | 0 |
| `spell2Casts` | integer | 9330 | 0 |
| `spell2Id` | integer | 9330 | 0 |
| `spell3Casts` | integer | 9330 | 0 |
| `spell4Casts` | integer | 9330 | 0 |
| `subteamPlacement` | integer | 9330 | 0 |
| `summoner1Casts` | integer | 9330 | 0 |
| `summoner2Casts` | integer | 9330 | 0 |
| `summonerId` | integer | 9330 | 0 |
| `summonerLevel` | integer | 9330 | 0 |
| `summonerName` | string | 9330 | 0 |
| `teamEarlySurrendered` | boolean | 9330 | 0 |
| `teamIGNBSurrendered` | boolean | 5220 | 0 |
| `teamId` | integer | 9330 | 0 |
| `teamPosition` | string | 9330 | 0 |
| `timeCCingOthers` | integer | 9330 | 0 |
| `timePlayed` | integer | 9330 | 0 |
| `totalAllyJungleMinionsKilled` | integer | 9330 | 0 |
| `totalDamageDealt` | integer | 9330 | 0 |
| `totalDamageDealtToChampions` | integer | 9330 | 0 |
| `totalDamageShieldedOnTeammates` | integer | 9330 | 0 |
| `totalDamageTaken` | integer | 9330 | 0 |
| `totalEnemyJungleMinionsKilled` | integer | 9330 | 0 |
| `totalHeal` | integer | 9330 | 0 |
| `totalHealsOnTeammates` | integer | 9330 | 0 |
| `totalMinionsKilled` | integer | 9330 | 0 |
| `totalTimeCCDealt` | integer | 9330 | 0 |
| `totalTimeSpentDead` | integer | 9330 | 0 |
| `totalUnitsHealed` | integer | 9330 | 0 |
| `tripleKills` | integer | 9330 | 0 |
| `trueDamageDealt` | integer | 9330 | 0 |
| `trueDamageDealtToChampions` | integer | 9330 | 0 |
| `trueDamageTaken` | integer | 9330 | 0 |
| `turretKills` | integer | 9330 | 0 |
| `turretTakedowns` | integer | 9330 | 0 |
| `turretsLost` | integer | 9330 | 0 |
| `unrealKills` | integer | 9330 | 0 |
| `visionClearedPings` | integer | 9330 | 0 |
| `visionScore` | integer | 9330 | 0 |
| `visionWardsBoughtInGame` | integer | 9330 | 0 |
| `wardsKilled` | integer | 9330 | 0 |
| `wardsPlaced` | integer | 9330 | 0 |
| `wasAfk` | boolean | 3870 | 0 |
| `wasPremadeWithIGNBGameEndCauser` | boolean | 5160 | 0 |
| `wasPremadeWithSevereTransgressor` | boolean | 5160 | 0 |
| `wasSevereTransgressor` | boolean | 5160 | 0 |
| `win` | boolean | 9330 | 0 |

## 玩家嵌套结构

| 字段路径 | 类型及出现次数 |
| --- | --- |
| `PlayerBehavior` | object: 5730 |
| `PlayerBehavior.PlayerBehavior_IsHeroInCombat` | integer: 5730 |
| `challenges` | object: 9330 |
| `challenges.12AssistStreakCount` | number: 9330 |
| `challenges.HealFromMapSources` | number: 9330 |
| `challenges.InfernalScalePickup` | number: 9330 |
| `challenges.SWARM_DefeatAatrox` | number: 9330 |
| `challenges.SWARM_DefeatBriar` | number: 9330 |
| `challenges.SWARM_DefeatMiniBosses` | number: 9330 |
| `challenges.SWARM_EvolveWeapon` | number: 9330 |
| `challenges.SWARM_Have3Passives` | number: 9330 |
| `challenges.SWARM_KillEnemy` | number: 9330 |
| `challenges.SWARM_PickupGold` | number: 9330 |
| `challenges.SWARM_ReachLevel50` | number: 9330 |
| `challenges.SWARM_Survive15Min` | number: 9330 |
| `challenges.SWARM_WinWith5EvolvedWeapons` | number: 9330 |
| `challenges.abilityUses` | number: 9330 |
| `challenges.acesBefore15Minutes` | number: 9330 |
| `challenges.alliedJungleMonsterKills` | number: 9330 |
| `challenges.baronBuffGoldAdvantageOverThreshold` | number: 35 |
| `challenges.baronTakedowns` | number: 9330 |
| `challenges.blastConeOppositeOpponentCount` | number: 9330 |
| `challenges.bountyGold` | number: 9330 |
| `challenges.buffsStolen` | number: 9330 |
| `challenges.completeSupportQuestInTime` | number: 9330 |
| `challenges.controlWardsPlaced` | number: 9330 |
| `challenges.damagePerMinute` | number: 9330 |
| `challenges.damageTakenOnTeamPercentage` | number: 9330 |
| `challenges.dancedWithRiftHerald` | number: 9330 |
| `challenges.deathsByEnemyChamps` | number: 9330 |
| `challenges.dodgeSkillShotsSmallWindow` | number: 9330 |
| `challenges.doubleAces` | number: 9330 |
| `challenges.dragonTakedowns` | number: 9330 |
| `challenges.effectiveHealAndShielding` | number: 9330 |
| `challenges.elderDragonKillsWithOpposingSoul` | number: 9330 |
| `challenges.elderDragonMultikills` | number: 9330 |
| `challenges.enemyChampionImmobilizations` | number: 9330 |
| `challenges.enemyJungleMonsterKills` | number: 9330 |
| `challenges.epicMonsterKillsNearEnemyJungler` | number: 9330 |
| `challenges.epicMonsterKillsWithin30SecondsOfSpawn` | number: 9330 |
| `challenges.epicMonsterSteals` | number: 9330 |
| `challenges.epicMonsterStolenWithoutSmite` | number: 9330 |
| `challenges.fastestLegendary` | number: 184 |
| `challenges.firstTurretKilled` | number: 9330 |
| `challenges.firstTurretKilledTime` | number: 4565 |
| `challenges.fistBumpParticipation` | number: 9330 |
| `challenges.flawlessAces` | number: 9330 |
| `challenges.fullTeamTakedown` | number: 9330 |
| `challenges.gameLength` | number: 9330 |
| `challenges.getTakedownsInAllLanesEarlyJungleAsLaner` | number: 9330 |
| `challenges.goldPerMinute` | number: 9330 |
| `challenges.hadAfkTeammate` | number: 353 |
| `challenges.hadOpenNexus` | number: 9330 |
| `challenges.highestChampionDamage` | number: 933 |
| `challenges.highestCrowdControlScore` | number: 933 |
| `challenges.immobilizeAndKillWithAlly` | number: 9330 |
| `challenges.initialBuffCount` | number: 9330 |
| `challenges.initialCrabCount` | number: 9330 |
| `challenges.jungleCsBefore10Minutes` | number: 9330 |
| `challenges.junglerTakedownsNearDamagedEpicMonster` | number: 9330 |
| `challenges.kTurretsDestroyedBeforePlatesFall` | number: 9330 |
| `challenges.kda` | number: 9330 |
| `challenges.killAfterHiddenWithAlly` | number: 9330 |
| `challenges.killParticipation` | number: 9310 |
| `challenges.killedChampTookFullTeamDamageSurvived` | number: 9330 |
| `challenges.killingSprees` | number: 9330 |
| `challenges.killsNearEnemyTurret` | number: 9330 |
| `challenges.killsOnOtherLanesEarlyJungleAsLaner` | number: 9330 |
| `challenges.killsOnRecentlyHealedByAramPack` | number: 9330 |
| `challenges.killsUnderOwnTurret` | number: 9330 |
| `challenges.killsWithHelpFromEpicMonster` | number: 9330 |
| `challenges.knockEnemyIntoTeamAndKill` | number: 9330 |
| `challenges.landSkillShotsEarlyGame` | number: 9330 |
| `challenges.laneMinionsFirst10Minutes` | number: 9330 |
| `challenges.legendaryCount` | number: 9330 |
| `challenges.legendaryItemUsed` | array: 9330 |
| `challenges.legendaryItemUsed[]` | number: 41956 |
| `challenges.lostAnInhibitor` | number: 9330 |
| `challenges.maxKillDeficit` | number: 9330 |
| `challenges.mejaisFullStackInTime` | number: 9330 |
| `challenges.moreEnemyJungleThanOpponent` | number: 9330 |
| `challenges.multiKillOneSpell` | number: 9330 |
| `challenges.multiTurretRiftHeraldCount` | number: 9330 |
| `challenges.multikills` | number: 9330 |
| `challenges.multikillsAfterAggressiveFlash` | number: 9330 |
| `challenges.outerTurretExecutesBefore10Minutes` | number: 9330 |
| `challenges.outnumberedKills` | number: 9330 |
| `challenges.outnumberedNexusKill` | number: 9330 |
| `challenges.perfectDragonSoulsTaken` | number: 9330 |
| `challenges.perfectGame` | number: 9330 |
| `challenges.pickKillWithAlly` | number: 9330 |
| `challenges.poroExplosions` | number: 9330 |
| `challenges.quickCleanse` | number: 9330 |
| `challenges.quickFirstTurret` | number: 9330 |
| `challenges.quickSoloKills` | number: 9330 |
| `challenges.riftHeraldTakedowns` | number: 9330 |
| `challenges.saveAllyFromDeath` | number: 9330 |
| `challenges.scuttleCrabKills` | number: 9330 |
| `challenges.shortestTimeToAceFromFirstTakedown` | number: 6358 |
| `challenges.skillshotsDodged` | number: 9330 |
| `challenges.skillshotsHit` | number: 9330 |
| `challenges.snowballsHit` | number: 9330 |
| `challenges.soloBaronKills` | number: 9330 |
| `challenges.soloKills` | number: 9330 |
| `challenges.stealthWardsPlaced` | number: 9330 |
| `challenges.survivedSingleDigitHpCount` | number: 9330 |
| `challenges.survivedThreeImmobilizesInFight` | number: 9330 |
| `challenges.takedownOnFirstTurret` | number: 9330 |
| `challenges.takedowns` | number: 9330 |
| `challenges.takedownsAfterGainingLevelAdvantage` | number: 9330 |
| `challenges.takedownsBeforeJungleMinionSpawn` | number: 9330 |
| `challenges.takedownsFirstXMinutes` | number: 9330 |
| `challenges.takedownsInAlcove` | number: 9330 |
| `challenges.takedownsInEnemyFountain` | number: 9330 |
| `challenges.teamBaronKills` | number: 9330 |
| `challenges.teamDamagePercentage` | number: 9330 |
| `challenges.teamElderDragonKills` | number: 9330 |
| `challenges.teamRiftHeraldKills` | number: 9330 |
| `challenges.tookLargeDamageSurvived` | number: 9330 |
| `challenges.turretPlatesTaken` | number: 9330 |
| `challenges.turretTakedowns` | number: 9330 |
| `challenges.turretsTakenWithRiftHerald` | number: 9330 |
| `challenges.twentyMinionsIn3SecondsCount` | number: 9330 |
| `challenges.twoWardsOneSweeperCount` | number: 9330 |
| `challenges.unseenRecalls` | number: 9330 |
| `challenges.visionScorePerMinute` | number: 9330 |
| `challenges.voidMonsterKill` | number: 9330 |
| `challenges.wardTakedowns` | number: 9330 |
| `challenges.wardTakedownsBefore20M` | number: 9330 |
| `challenges.wardsGuarded` | number: 9330 |
| `missions` | object: 9330 |
| `missions.2026_S1A1_SR_FaerieWards` | integer: 9330 |
| `missions.2026_S1A1_SR_GrowthSmashed` | integer: 9330 |
| `missions.2026_S1A1_SR_RoleQuestComplete` | integer: 9330 |
| `missions.2026_S1A1_Skins_Ashe` | integer: 9330 |
| `missions.2026_S1A1_Skins_AurelionSol` | integer: 6430 |
| `missions.2026_S1A1_Skins_Briar` | integer: 9330 |
| `missions.2026_S1A1_Skins_Caitlyn` | integer: 9330 |
| `missions.2026_S1A1_Skins_Camille` | integer: 9330 |
| `missions.2026_S1A1_Skins_Galio` | integer: 9330 |
| `missions.2026_S1A1_Skins_Jayce` | integer: 9330 |
| `missions.2026_S1A1_Skins_Katarina` | integer: 9330 |
| `missions.2026_S1A1_Skins_Lillia` | integer: 9330 |
| `missions.2026_S1A1_Skins_Nautilus` | integer: 9330 |
| `missions.2026_S1A1_Skins_Ornn` | integer: 9330 |
| `missions.2026_S1A1_Skins_Poppy` | integer: 9330 |
| `missions.2026_S1A1_Skins_Samira` | integer: 9330 |
| `missions.2026_S1A1_Skins_Seraphine` | integer: 9330 |
| `missions.2026_S1A1_Skins_Viego` | integer: 6970 |
| `missions.2026_S1A1_Skins_Yasuo` | integer: 9330 |
| `missions.2026_S1A1_Skins_Yuumi` | integer: 9330 |
| `missions.2026_S1A1_Skins_Ziggs` | integer: 9330 |
| `missions.2026_S1A2_Shyvana_AOE` | integer: 5730 |
| `missions.2026_S1A2_Skins_Blitzcrank` | integer: 5730 |
| `missions.2026_S1A2_Skins_Maokai` | integer: 5730 |
| `missions.2026_S1A2_Skins_Mordekaiser` | integer: 5730 |
| `missions.2026_S1A2_Skins_Naafiri` | integer: 5730 |
| `missions.2026_S1A2_Skins_Sejuani` | integer: 5730 |
| `missions.2026_S1A2_Skins_Senna` | integer: 5730 |
| `missions.2026_S1A2_Skins_Sivir` | integer: 5730 |
| `missions.2026_S1A2_Skins_Swain` | integer: 5730 |
| `missions.2026_S1A2_Skins_TahmKench` | integer: 5730 |
| `missions.2026_S1A2_Skins_Vex` | integer: 5730 |
| `missions.2026_S1A2_Skins_Vladimir` | integer: 5730 |
| `missions.2026_S1A2_Skins_Warwick` | integer: 5730 |
| `missions.2026_S1A2_Skins_Xerath` | integer: 5730 |
| `missions.2026_S1A2_Skins_Zac` | integer: 5730 |
| `missions.2026_S2A1_Event_Arena_BraveryChampions` | integer: 5430 |
| `missions.2026_S2A1_Event_Arena_ReviveAllies` | integer: 5280 |
| `missions.2026_S2A1_Event_Arena_UsePowerFlowers` | integer: 5280 |
| `missions.2026_S2A1_Event_ChampionHitFromBrush` | integer: 5280 |
| `missions.2026_S2A1_Event_UseScryersBloom` | integer: 5430 |
| `missions.2026_S2A2_Event_DealBurnDamage` | integer: 5280 |
| `missions.2026_S2A2_Event_HitSnowballs` | integer: 5280 |
| `missions.2026_S2A2_Kiwi_AbilityAugments` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_AugmentDamage` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_AugmentRerolls` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_CollectHats` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_HitChampWithAbilities` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_ImmobilizeChamps` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_PlayFighterSupport` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_PlayMageAssassin` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_PlayMarksmanTank` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_Takedowns` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_UseSummoners` | integer: 5220 |
| `missions.2026_S2A2_Kiwi_Weekly` | integer: 730 |
| `missions.2026_S2A2_Locke_BurstDamage` | integer: 5280 |
| `missions.2026_S3A1_Event_Charity_Seraphine` | integer: 3680 |
| `missions.2026_S3A1_HoL2026_Takedowns` | integer: 3680 |
| `missions.2026_S3A2_Event_ARURF_CastAbilities` | integer: 3680 |
| `missions.2026_S3A2_Event_Kiwi_HatCount` | integer: 3680 |
| `missions.2026_S3A2_Event_Kiwi_PlatinumRecord` | integer: 3320 |
| `missions.2026_S3A2_Event_Kiwi_Takedowns` | integer: 3320 |
| `missions.2026_S3A2_Event_Kiwi_UnlockAugment` | integer: 3320 |
| `missions.2026_S3A2_Kiwi_PlayFighterSupport` | integer: 3320 |
| `missions.2026_S3A2_Kiwi_PlayMageAssassin` | integer: 3320 |
| `missions.2026_S3A2_Kiwi_PlayMarksmanTank` | integer: 3320 |
| `missions.ActMission_S1_A2_ArenaRoundsWon` | integer: 6010 |
| `missions.ActMission_S1_A2_BloodyPetalsCollected` | integer: 6010 |
| `missions.ActMission_S1_A2_FeatsOfStrength` | integer: 6010 |
| `missions.DemonsHand_MissionPointsA` | integer: 6010 |
| `missions.DemonsHand_MissionPointsB` | integer: 6010 |
| `missions.DemonsHand_MissionPointsC` | integer: 6010 |
| `missions.DemonsHand_MissionPointsD` | integer: 6010 |
| `missions.DemonsHand_MissionPointsE` | integer: 6010 |
| `missions.DemonsHand_MissionPointsF` | integer: 6010 |
| `missions.Event_2025LR_StructuresEpicMonsters` | integer: 6010 |
| `missions.Event_ARAM_Docks` | integer: 6010 |
| `missions.Event_ARAM_Hexgates` | integer: 6010 |
| `missions.Event_Brawl_Jungle` | integer: 6010 |
| `missions.Event_Brawl_Minions` | integer: 6010 |
| `missions.Event_S1_A1_AprilFools_Dragon` | integer: 6010 |
| `missions.Event_S1_A1_AprilFools_Snowball` | integer: 6010 |
| `missions.Event_S1_A2_AprilFools_Dragon` | integer: 6010 |
| `missions.Event_S1_A2_AprilFools_Garen_Play` | integer: 6010 |
| `missions.Event_S1_A2_AprilFools_Garen_Takedown` | integer: 6010 |
| `missions.Event_S1_A2_AprilFools_Snowball` | integer: 6010 |
| `missions.Event_S1_A2_Arena_BraveryChampions` | integer: 6010 |
| `missions.Event_S1_A2_Arena_NoxianChampions` | integer: 6010 |
| `missions.Event_S1_A2_Arena_ReviveAllies` | integer: 6010 |
| `missions.Event_S1_A2_Esports_TakedownEpicMonstersSingleGame` | integer: 6010 |
| `missions.Event_S1_A2_Mordekaiser` | integer: 6010 |
| `missions.Event_S2A2Champ_DamageAbilities` | integer: 6010 |
| `missions.Event_S2A2Champ_DamageAutos` | integer: 6010 |
| `missions.Event_S2A2_Exalted` | integer: 6010 |
| `missions.Event_S2A2_MV` | integer: 6010 |
| `missions.Event_S2A2_PetalPoints` | integer: 6010 |
| `missions.HoL_ChampionsDamagedWhileHidden` | integer: 6010 |
| `missions.HoL_ControlWardsKilled` | integer: 6010 |
| `missions.HoL_Elite_AsheCrystalArrowTakedowns` | integer: 6010 |
| `missions.HoL_Elite_AsheHawkshotChampsRevealed` | integer: 6010 |
| `missions.HoL_Elite_EzrealEssenceFluxDetonated` | integer: 6010 |
| `missions.HoL_Elite_EzrealTrueshotBarrageMultiHit` | integer: 6010 |
| `missions.HoL_Elite_KaiSaAbilitiesUpgraded` | integer: 6010 |
| `missions.HoL_Elite_KaiSaKillerInstinctKills` | integer: 6010 |
| `missions.HoL_Elite_LucianCullingHits` | integer: 6010 |
| `missions.HoL_Elite_LucianPiercingLightMultiHit` | integer: 6010 |
| `missions.HoL_Elite_VayneCondemnStun` | integer: 6010 |
| `missions.HoL_Elite_VayneTumbleDodge` | integer: 6010 |
| `missions.HoL_EnemyTakedownUnderTower` | integer: 6010 |
| `missions.HoL_FightsSurvivedWhileLowHealth` | integer: 6010 |
| `missions.HoL_HiddenEnemiesDamaged` | integer: 6010 |
| `missions.HoL_JungleCampsStolen` | integer: 6010 |
| `missions.HoL_KillsWhileLowHealth` | integer: 6010 |
| `missions.HoL_OutnumberedTakedowns` | integer: 6010 |
| `missions.HoL_ShutdownGoldCollected` | integer: 6010 |
| `missions.HoL_SoloKills` | integer: 6010 |
| `missions.HoL_TurretsTakenWithinMinutes` | integer: 6010 |
| `missions.Missions_BXP_EarnedPerGame` | integer: 9330 |
| `missions.Missions_CannonMinionsKilled` | integer: 9330 |
| `missions.Missions_ChampionTakedownsWhileGhosted` | integer: 9330 |
| `missions.Missions_ChampionTakedownsWithIgnite` | integer: 9330 |
| `missions.Missions_ChampionsHitWithAbilitiesEarlyGame` | integer: 9330 |
| `missions.Missions_ChampionsKilled` | integer: 9330 |
| `missions.Missions_CreepScore` | integer: 9330 |
| `missions.Missions_CreepScoreBy10Minutes` | integer: 9330 |
| `missions.Missions_Crepe_DamageDealtSpeedZone` | integer: 6010 |
| `missions.Missions_Crepe_SnowballLanded` | integer: 6010 |
| `missions.Missions_Crepe_TakedownsWithInhibBuff` | integer: 6010 |
| `missions.Missions_DamageToChampsWithItems` | integer: 9330 |
| `missions.Missions_DamageToStructures` | integer: 9330 |
| `missions.Missions_DestroyPlants` | integer: 9330 |
| `missions.Missions_DominationRune` | integer: 9330 |
| `missions.Missions_GoldFromStructuresDestroyed` | integer: 9330 |
| `missions.Missions_GoldFromTurretPlatesTaken` | integer: 9330 |
| `missions.Missions_GoldPerMinute` | integer: 9330 |
| `missions.Missions_HealingFromLevelObjects` | integer: 9330 |
| `missions.Missions_HexgatesUsed` | integer: 9330 |
| `missions.Missions_ImmobilizeChampions` | integer: 9330 |
| `missions.Missions_InspirationRune` | integer: 9330 |
| `missions.Missions_LegendaryItems` | integer: 9330 |
| `missions.Missions_MinionsKilled` | integer: 9330 |
| `missions.Missions_PeriodicDamage` | integer: 9330 |
| `missions.Missions_PlaceUsefulControlWards` | integer: 9330 |
| `missions.Missions_PlaceUsefulWards` | integer: 9330 |
| `missions.Missions_PorosFed` | integer: 9330 |
| `missions.Missions_PrecisionRune` | integer: 9330 |
| `missions.Missions_ResolveRune` | integer: 9330 |
| `missions.Missions_SnowballsHit` | integer: 9330 |
| `missions.Missions_SorceryRune` | integer: 9330 |
| `missions.Missions_TakedownBaronsElderDragons` | integer: 9330 |
| `missions.Missions_TakedownDragons` | integer: 9330 |
| `missions.Missions_TakedownEpicMonsters` | integer: 9330 |
| `missions.Missions_TakedownEpicMonstersSingleGame` | integer: 9330 |
| `missions.Missions_TakedownGold` | integer: 9330 |
| `missions.Missions_TakedownStructures` | integer: 9330 |
| `missions.Missions_TakedownWards` | integer: 9330 |
| `missions.Missions_TakedownsAfterExhausting` | integer: 9330 |
| `missions.Missions_TakedownsAfterTeleporting` | integer: 9330 |
| `missions.Missions_TakedownsBefore15Min` | integer: 9330 |
| `missions.Missions_TakedownsUnderTurret` | integer: 9330 |
| `missions.Missions_TakedownsWithHelpFromMonsters` | integer: 9330 |
| `missions.Missions_TimeSpentActivelyPlaying` | integer: 9330 |
| `missions.Missions_TotalGold` | integer: 9330 |
| `missions.Missions_TrueDamageToStructures` | integer: 9330 |
| `missions.Missions_TurretPlatesDestroyed` | integer: 9330 |
| `missions.Missions_TwoChampsKilledWithSameAbility` | integer: 9330 |
| `missions.Missions_VoidMitesSummoned` | integer: 9330 |
| `missions.PlayerScore0` | number: 9330 |
| `missions.PlayerScore1` | number: 9330 |
| `missions.PlayerScore10` | number: 9330 |
| `missions.PlayerScore11` | number: 9330 |
| `missions.PlayerScore2` | number: 9330 |
| `missions.PlayerScore3` | number: 9330 |
| `missions.PlayerScore4` | number: 9330 |
| `missions.PlayerScore5` | number: 9330 |
| `missions.PlayerScore6` | number: 9330 |
| `missions.PlayerScore7` | number: 9330 |
| `missions.PlayerScore8` | number: 9330 |
| `missions.PlayerScore9` | number: 9330 |
| `missions.S3A1_Event_DoombotsTakenDownBefore5` | integer: 6010 |
| `missions.S3A1_PlayAsDemaciansOrAgainstNoxians` | integer: 6010 |
| `missions.S3A1_Takedowns` | integer: 6010 |
| `missions.S3A2_PrismaticAug` | integer: 6010 |
| `missions.S3A2_ZaahenUnlock` | integer: 6010 |
| `missions.SeasonalMissions_TakedownAtakhan` | integer: 6010 |
| `missions.WeeklyMission_S2_DamagingAbilities` | integer: 6010 |
| `missions.WeeklyMission_S2_FeatsOfStrength` | integer: 6010 |
| `missions.WeeklyMission_S2_SpiritPetals` | integer: 6010 |
| `perks` | object: 9330 |
| `perks.statPerks` | object: 9330 |
| `perks.statPerks.defense` | integer: 9330 |
| `perks.statPerks.flex` | integer: 9330 |
| `perks.statPerks.offense` | integer: 9330 |
| `perks.styles` | array: 9330 |
| `perks.styles[]` | object: 18660 |
| `perks.styles[].description` | string: 18660 |
| `perks.styles[].selections` | array: 18660 |
| `perks.styles[].selections[]` | object: 55980 |
| `perks.styles[].selections[].perk` | integer: 55980 |
| `perks.styles[].selections[].var1` | integer: 55980 |
| `perks.styles[].selections[].var2` | integer: 55980 |
| `perks.styles[].selections[].var3` | integer: 55980 |
| `perks.styles[].style` | integer: 18660 |

## 团队与比赛嵌套结构

| 字段路径 | 类型及出现次数 |
| --- | --- |
| `teams` | array: 933 |
| `teams[]` | object: 1866 |
| `teams[].bans` | array: 1866 |
| `teams[].feats` | object: 810 |
| `teams[].feats.EPIC_MONSTER_KILL` | object: 810 |
| `teams[].feats.EPIC_MONSTER_KILL.featState` | integer: 810 |
| `teams[].feats.FIRST_BLOOD` | object: 810 |
| `teams[].feats.FIRST_BLOOD.featState` | integer: 810 |
| `teams[].feats.FIRST_TURRET` | object: 810 |
| `teams[].feats.FIRST_TURRET.featState` | integer: 810 |
| `teams[].objectives` | object: 1866 |
| `teams[].objectives.atakhan` | object: 1260 |
| `teams[].objectives.atakhan.first` | boolean: 1260 |
| `teams[].objectives.atakhan.kills` | integer: 1260 |
| `teams[].objectives.baron` | object: 1866 |
| `teams[].objectives.baron.first` | boolean: 1866 |
| `teams[].objectives.baron.kills` | integer: 1866 |
| `teams[].objectives.champion` | object: 1866 |
| `teams[].objectives.champion.first` | boolean: 1866 |
| `teams[].objectives.champion.kills` | integer: 1866 |
| `teams[].objectives.dragon` | object: 1866 |
| `teams[].objectives.dragon.first` | boolean: 1866 |
| `teams[].objectives.dragon.kills` | integer: 1866 |
| `teams[].objectives.horde` | object: 1866 |
| `teams[].objectives.horde.first` | boolean: 1866 |
| `teams[].objectives.horde.kills` | integer: 1866 |
| `teams[].objectives.inhibitor` | object: 1866 |
| `teams[].objectives.inhibitor.first` | boolean: 1866 |
| `teams[].objectives.inhibitor.kills` | integer: 1866 |
| `teams[].objectives.riftHerald` | object: 1866 |
| `teams[].objectives.riftHerald.first` | boolean: 1866 |
| `teams[].objectives.riftHerald.kills` | integer: 1866 |
| `teams[].objectives.tower` | object: 1866 |
| `teams[].objectives.tower.first` | boolean: 1866 |
| `teams[].objectives.tower.kills` | integer: 1866 |
| `teams[].objectives.voidGator` | object: 606 |
| `teams[].objectives.voidGator.first` | boolean: 606 |
| `teams[].objectives.voidGator.kills` | integer: 606 |
| `teams[].teamId` | integer: 1866 |
| `teams[].win` | boolean: 1866 |
