(() => {
'use strict';
const art = {"cat":"../skin-art/c7/c7280c5d5b7855c5f1f48a4ba5f724f708ddd625e45e0520c1c4c73c371f323c.webp","arcane":"../skin-art/3d/3d3c1fd2e1d4b0cfd6ee89c30f594ecca01da5c492db91a56fd714002394ebdf.webp","duo":"../skin-art/1a/1ab9554636322a1a76921e0b99f5378f6ccc8e956270c9a13d86113b12944163.webp","mark":"../ui/favicon.svg","Annie":"../game-assets/images/8d20d887f72d58c7e6991fe8.webp","sp_1":"../skin-art/46/467cbf3d890d2ff42d12467dba3b2e2ecf2f838a00ffd257b6ae459a98da6c9d.webp","Olaf":"../game-assets/images/9b2f1f391b0cc3fffb24cf42.webp","sp_2":"../skin-art/60/60d26d0ba6f2876b9ec2bf7aa4dbe0801439ff7c7ab60423da413656736a7218.webp","Galio":"../game-assets/images/40d1da9fbecc4a61824703af.webp","sp_3":"../skin-art/70/705f61a6d2c42f7da5cfc4e3ffea4f445afd18b82f98ac9df46da49873bc9b16.webp","TwistedFate":"../game-assets/images/7ce4891035929113e24dd106.webp","sp_4":"../skin-art/85/85a0d668e355b751b0d62547629709656a38a54c7af667d3c8a3e6da1b57a528.webp","XinZhao":"../game-assets/images/73aae2c9613ad43b7678261d.webp","sp_5":"../skin-art/82/823b16b318d4a2779b6fd02a1c7d2870aac78a7811e52bdf50ee6b9b46d09596.webp","Urgot":"../game-assets/images/f19a5e20688da399ed4336eb.webp","sp_6":"../skin-art/29/29e6c8075a35b4eb942baaa8d996770f39c3809a68191f45611ba66e10f47e9d.webp","Leblanc":"../game-assets/images/4c40dae0eba905d66972976c.webp","sp_7":"../skin-art/4f/4f8c2192cf9a5df4e808980dd6ce26070e35ed197ed421d94d7428c41904052f.webp","Vladimir":"../game-assets/images/26b374533d55832c9bce69f5.webp","sp_8":"../skin-art/5f/5f9a59f1dfa0882cdefccce948064c50dbdd07c8147107c99cf0f0ddf626bae2.webp","FiddleSticks":"../game-assets/images/276d414a53bd24800b7ef279.webp","sp_9":"../skin-art/ba/ba4fab293a9eb7b96639c13341bce2e3fb211a968aa82427a43386ee50aa45fe.webp","Kayle":"../game-assets/images/1bf115862c7d15b88666c521.webp","sp_10":"../skin-art/5f/5f6903b9caad5828345a8822bf43d0d9118d19e405341dc9b70314626e9aa6de.webp","MasterYi":"../game-assets/images/1d53bfb2d3915ff8f8b848f4.webp","sp_11":"../skin-art/8b/8b1445c42e8a3f0c63fff20932df9b60075936b56460f5e34936878b9afee143.webp","Alistar":"../game-assets/images/6f996a257d06d3fc7737fbb1.webp","sp_12":"../skin-art/31/31b42db007538f1d71b2fee143c6fd397181892b1e5314b676d1c6c47a79c4fc.webp","Ryze":"../game-assets/images/5eb626b1896c964e9d5cad52.webp","sp_13":"../skin-art/56/564fefbe2b99c348cc2fe489c30fbaea71310ef4c9258b7f1c51747304d7ef06.webp","Sion":"../game-assets/images/aaa2b3d8e6d91d18da4deb57.webp","sp_14":"../skin-art/ed/ed3da30cd410ae9835ce589f731948852ebd16aae30dc4bef81dcdccf3c6fff0.webp","Sivir":"../game-assets/images/ccee314f6f64c9e1baefcf7e.webp","sp_15":"../skin-art/9b/9bc704069e61eeff459e140459d92928e812acee6ccd1e6f3fd7437be7af17d6.webp","Soraka":"../game-assets/images/a266d8b59b9eb1efcaec241e.webp","sp_16":"../skin-art/96/96e502efbac407d36fda75caed8cf21ed792d122e54a891b1089b019b1d571b5.webp","Teemo":"../game-assets/images/1e6c97264c94f1cd4d15a62a.webp","sp_17":"../skin-art/24/240f4018d6442cdaf85ad8445100bb2b3788ad4734b20d0d4178830b94b168a0.webp","Tristana":"../game-assets/images/3d5a528ccd9bf12e03e98c3f.webp","sp_18":"../skin-art/3b/3b9b84eba802cbbb750dd5db996ee5315115b3af6983df3792f902466b57a497.webp","Warwick":"../game-assets/images/9820e0ab0a20479517f613a8.webp","sp_19":"../skin-art/af/af2ac0a2ed0389c8658a0d600ad8b42cfdd254437cf1fbceffeef362801c37b8.webp","Nunu":"../game-assets/images/dd35650cc11644f843975a4c.webp","sp_20":"../skin-art/33/33617eeba0687bd76b1f55d2f3b4841d3c0ed150b1c49a394f508035fd28034c.webp","MissFortune":"../game-assets/images/2e114801c6eddd30c54c6d11.webp","sp_21":"../skin-art/9a/9a0dd269593229aa5d43fb4f7a6c5b84f551428ff81a9b9df08814480b2e74d1.webp","Ashe":"../game-assets/images/757a037279fd86eb64c7329d.webp","sp_22":"../skin-art/fd/fd82f086d7e8befcd75ad6d76c502f840ff4bc7d59a2fe2dbd75e01ed9c06007.webp","Tryndamere":"../game-assets/images/4a8c95721ed0e6d42bd66b1c.webp","sp_23":"../skin-art/2a/2adb193e319b76cf49427743c906d88235eb643ae8a10cfead53985561f9059e.webp","Jax":"../game-assets/images/f2d9e93d9a9fe44a201b0d85.webp","sp_24":"../skin-art/16/1649244029527ca4128e147c4288a38c37273dbe1706fd84d2d0199b1c9e4687.webp","Morgana":"../game-assets/images/8306bd4f1777e6134114034f.webp","sp_25":"../skin-art/b0/b0b46d8cd389183e849e89b5bb26c2411ece5f966a6617344e863896ec89d3ad.webp","Zilean":"../game-assets/images/7d4ad2c17e6254ebdc5b9bf1.webp","sp_26":"../skin-art/6b/6b3b588f91d616b7fc30c5ca191c945fa8509191dc1a2a868e9258b491db0b66.webp","Singed":"../game-assets/images/4722ef1631f50f6bf1fb3d59.webp","sp_27":"../skin-art/9d/9daf43ca16bb1d499379ad68173031327d68c22149f1f84c304a421bd9b09def.webp","Evelynn":"../game-assets/images/3041370e51c8cc7ffbfcfcc6.webp","sp_28":"../skin-art/81/81e0682405e508db16d1948e5d8abcda693312204d22a27efc2ce59f776d98fd.webp","Twitch":"../game-assets/images/e0340375050be4e951520e6c.webp","sp_29":"../skin-art/66/66893bc2a86dd91f6897ca484f33f62807d476dcf346f69ed3a56ef0fd193ff0.webp","Karthus":"../game-assets/images/b2a52324d98ac99c0e061c4c.webp","sp_30":"../skin-art/2c/2c3a0038b7d2eb99efadf923314cccb0b523fc28bab344256baf8f3fd3531211.webp","Chogath":"../game-assets/images/64fa5879ba85e8bc9ec61037.webp","sp_31":"../skin-art/34/3452ea78b5aa5b87bf9485cb08709b3cf1187b4641dccf0022d160bf67f42bff.webp","Amumu":"../game-assets/images/74b6643324a367e219a86d3b.webp","sp_32":"../skin-art/4b/4b870e1a1be2441146834efb0023d8f7373f83819f668466fb204a68ed7e8fc9.webp","Rammus":"../game-assets/images/78011a340fd44fb8fcfa0964.webp","sp_33":"../skin-art/2a/2a6dd1e4a222f6a97a30ceb2c7ad50c9edf4121e98892a17f0d8029dd92b401a.webp","Anivia":"../game-assets/images/a15ba96ef268634abc7f7b3b.webp","sp_34":"../skin-art/c9/c9ae961b37ec8fac3a1995a08aba3e5f1f8eb27975d3e6b36c93babc26638789.webp","Shaco":"../game-assets/images/25fb1e43ebc5ed5be8636f03.webp","sp_35":"../skin-art/49/49b9f7c314a0a1521598e4a1f192381ebcc4cb8399ec7f2547ec36c41fed0a27.webp","DrMundo":"../game-assets/images/3adb9ca76de988c57736f72e.webp","sp_36":"../skin-art/30/3070906cc2cb4878547f4a28b5813e52e8f8294dd1cdb881414a3aa40bcdca00.webp","Sona":"../game-assets/images/54d96494f8161c4b04e69fef.webp","sp_37":"../skin-art/bc/bc9b046cc151d926e8ad966dee1b10df5a3a64d807cd0bc5abfbd8d0d1a68fd2.webp","Kassadin":"../game-assets/images/a4ec7318e1726a9a0830a4b4.webp","sp_38":"../skin-art/81/8179e496ca5dc0fca16d85c4a1398a288b140a1b00ea0003a8c6453d65095ab8.webp","Irelia":"../game-assets/images/6e3fc30ae7a36407eaf76667.webp","sp_39":"../skin-art/97/973e75146fcde9fc506d035799134f08f9f0408a84866e407d094e205496e334.webp","Janna":"../game-assets/images/57895920f68f21fe52fd0066.webp","sp_40":"../skin-art/85/859a5454eb75f518e24ff0512ff2a0d06235b774452c9a7a69353fe94e08d0c2.webp","Gangplank":"../game-assets/images/7d1afcc67077750352a77115.webp","sp_41":"../skin-art/4d/4df8d2ce3e1aa19f45bf6e69638909e4d8feecd0e81b4be7a5fd036c123c3f8c.webp","Corki":"../game-assets/images/0ac14bdc4a2d7c93fac1902b.webp","sp_42":"../skin-art/90/90957428235a748375ae9ddcec69f0998561dd75d433bae266b442545442d1be.webp","Karma":"../game-assets/images/ee37a2bc8ff70f9e9e6bf8c7.webp","sp_43":"../skin-art/8b/8b27e975d244935beb5f8a936c4f0609687e30ec8c62143c7c3176b6b9987383.webp","Taric":"../game-assets/images/3046f6221379dbbf7ae57ac9.webp","sp_44":"../skin-art/01/01f7ad31032be87aeb79ea8c69eeff11317036e41b13b16db76b0fd00ea3864d.webp","Veigar":"../game-assets/images/760d05279c7e0607b98667aa.webp","sp_45":"../skin-art/fd/fd017e5921a25f2b26c845a6bd99c8eae73acf988b2cca0209ac8b9bebf4452c.webp","Trundle":"../game-assets/images/343b9c845bf41528551e0661.webp","sp_48":"../skin-art/d9/d9b8d9a96ce3a53ce97ddb7ca08fa41ff0a6d04f0758ef2fd6e5d17a81ffe746.webp","Swain":"../game-assets/images/9604c82cf022c9b07088304f.webp","sp_50":"../skin-art/46/464567e20329451426ffb25975b907328252298ed5b7c6dd89916806f69929fb.webp","Caitlyn":"../game-assets/images/d1ca2d6bb6fb072d35b81cfe.webp","sp_51":"../skin-art/bc/bcf2ef586e3d2e142df0c8db39e02db79faec061d42384958c358913034d7fb2.webp","Blitzcrank":"../game-assets/images/1797d9fda8a1ec7e31d4fb41.webp","sp_53":"../skin-art/e3/e352eaae9053ecf4179617fc2200bccca404a55d783deef967c384a4486e48fd.webp","Malphite":"../game-assets/images/da4a165b3c1a358801311670.webp","sp_54":"../skin-art/30/3062aa9fbdcfca75cabf0f2454b575bda994fdb628f66ee6bd0f03a8815aae90.webp","Katarina":"../game-assets/images/5a2b797c9e6fa24ca5a79f16.webp","sp_55":"../skin-art/03/0342171aa0ae07e79db9876139fcfea3385427cf806e316a727969ad0e570c41.webp","Nocturne":"../game-assets/images/e4afa9a3d7739d6bf3ac8f0c.webp","sp_56":"../skin-art/93/930a5bab29b8941b81069be1798faff2d48d8986a99bce124ba5a253fdb92bc0.webp","Maokai":"../game-assets/images/48d8379fbde0bac9055f00a3.webp","sp_57":"../skin-art/d0/d09383414e348a0f368f9e03cc61fb9be6baf326ba74420d9c155b84adeac0d1.webp","Renekton":"../game-assets/images/df5841ca4c11a7425a8d4e64.webp","sp_58":"../skin-art/b4/b4a592e96d2cd922da385e0fa14463cc6cf85004447c0126f8c6c2b06f42c8e0.webp","JarvanIV":"../game-assets/images/f12f775d160deea108419f92.webp","sp_59":"../skin-art/37/3721e4d0eff86e766126359f4ec759c8b6778007fe4584d18d11ca8be3f74446.webp","Elise":"../game-assets/images/03c9a1873f16aae8d20c9a3b.webp","sp_60":"../skin-art/06/06c6139eabf5f8d50e799e7ddb3cc147aabec0c87353c498e698834ee8c5c98c.webp","Orianna":"../game-assets/images/15bdd415c6680e12e39f7c79.webp","sp_61":"../skin-art/c1/c1d79f3fd0f199ae256a0d019c6816a65f931c1c4231087f3640f54e969378ce.webp","MonkeyKing":"../game-assets/images/b562f517edf4b364d00ee98c.webp","sp_62":"../skin-art/17/17cd9048a4dd35088c8b864e8b1dc7a598e9380f185ba3d66701319c72321514.webp","Brand":"../game-assets/images/afb2f1d375dddd92788e5f2f.webp","sp_63":"../skin-art/f8/f83073253f6dbe4e623a2e7d3761c305741cc1d8cf20c359cb1c9d5db41e5637.webp","LeeSin":"../game-assets/images/1408b3af47fc8938b779981d.webp","sp_64":"../skin-art/ac/ac7e4ed55543b31851791d7bc84961d38b8d7f6ad92484fcb60c3259b485af75.webp","Vayne":"../game-assets/images/565cf5526803172b7a810499.webp","sp_67":"../skin-art/3f/3fd360b9581c91659249d77ddd35177f6190863a7b02f2efeb9fa2ae172eb78c.webp","Rumble":"../game-assets/images/1ecc611da6edd48b70253443.webp","sp_68":"../skin-art/b5/b5b0e5cd041ad005b9f5b0f2e55310428a1c8bc9bc86029aa672a138b5aaf9ce.webp","Cassiopeia":"../game-assets/images/9bd8e5ec3faa0a7010a5cbbe.webp","sp_69":"../skin-art/f3/f38afd0065095e18d74259495f7c749e2960e7afbe535d005c7aba6ba8c1ac9a.webp","Skarner":"../game-assets/images/2e76863a1edfddda2e2edd16.webp","sp_72":"../skin-art/16/16df6bd1ef85f94692d66d9df63dcc6c9a87c7d3ed9b1e62d562825d6407ac51.webp","Heimerdinger":"../game-assets/images/fce0ae9e16bff7782bd7c6e0.webp","sp_74":"../skin-art/b6/b66641b192c64bb4c136aaa6e6b5894a6086f9f35a9c03c709b634a6374a7409.webp","Nasus":"../game-assets/images/7c6e99e65c2468058bdaad2e.webp","sp_75":"../skin-art/bf/bfbaaeecfbf60c26d2b33030c257131c3148802172c692dc7f5ed8556f1d5153.webp","Nidalee":"../game-assets/images/08e0111f1029503a8281a571.webp","sp_76":"../skin-art/de/de6c4226ca4a0a529b08c99553dcece79d324605ba2c72cf1a1dad2151360b51.webp","Udyr":"../game-assets/images/830a4e24c3b27247e9b97e82.webp","sp_77":"../skin-art/68/686eee6fd4af241679971b3aa84425f1cf196ab63a29fe3931736acd4bb3a46e.webp","Poppy":"../game-assets/images/f6444873e905a59cbce71f75.webp","sp_78":"../skin-art/05/05afcd735cd6ac14aa3140bbeebd5a521fda11f315ebd9e34b990b7a26569267.webp","Gragas":"../game-assets/images/762c4ee4a254f777d1491ae3.webp","sp_79":"../skin-art/2f/2f8bf5403ca8c958d68fd1264eadd73066bb34275c404233589c7d8811672afa.webp","Pantheon":"../game-assets/images/f491248aadea5e8b4035055f.webp","sp_80":"../skin-art/70/70ba656398381b138e2a0d8d901dcee27337d923fc7108d5edd4506b8bb1488f.webp","Ezreal":"../game-assets/images/aab3cc83e1a86261bf615e68.webp","sp_81":"../skin-art/c3/c34f1ede6fd079c3b8d8fe751653503405ce9a268aaa1b09de9ffafb8b6a8804.webp","Mordekaiser":"../game-assets/images/1128168a56a584356dac244a.webp","sp_82":"../skin-art/5b/5b8c9ed0b30a98a9b2591594293af4c6c354742d8bc9a00397e17d094a18662a.webp","Yorick":"../game-assets/images/7e434f2fcd40574fc583ead1.webp","sp_83":"../skin-art/e7/e79479f612969b5c885b91d6c0ed663e785cc7604e1b1c750ecdf6d070354b41.webp","Akali":"../game-assets/images/d09853137c936f8aa519dc74.webp","sp_84":"../skin-art/33/336ba3be994c0e9ac2538c0fa0d861a421010ac9ce9a2df4c5f7f84c2505b3b4.webp","Kennen":"../game-assets/images/a531770bb7ccb1f97a1171c0.webp","sp_85":"../skin-art/bb/bbfa85e23d316481fb0fa1e1b40ddde37ae68f7aa2ddee3d0c3985c74edd3003.webp","Garen":"../game-assets/images/0568996749dc471e22f1c536.webp","sp_86":"../skin-art/f3/f3c8faa94f1ccd9336b2d18afd90d146cf39972f62b96b07914b3dd626eaf5f3.webp","Leona":"../game-assets/images/0aa8b444bf4a8cbc7c254c21.webp","sp_89":"../skin-art/d4/d438e9a95ce948925bef894010d4bf83d4c92695b48ae0301ac64ad5d2915c3c.webp","Malzahar":"../game-assets/images/c20458609d8f82621df84554.webp","sp_90":"../skin-art/5c/5c93bd955b7022b59eeb7e5e1b88e5d9e72e66689928a1962b630e96b5d19ae7.webp","Talon":"../game-assets/images/a5792364c2fe92513f3e0294.webp","sp_91":"../skin-art/d5/d54eebdb107b9a00327e79de53290ea84874d85df4e714eb047d729ec61c5e66.webp","Riven":"../game-assets/images/04dbba0f9922ed5a28e2203d.webp","sp_92":"../skin-art/4e/4e8e7dc25d14201525ed2e42ce8ebb7ab050264451ff8734d4cd9c7f60ca01d7.webp","KogMaw":"../game-assets/images/e4d5167c2e4eafc58c95927d.webp","sp_96":"../skin-art/3b/3b9383b28922f32feb1d0e87435378b6138811bf8af1d750bbae1a5847255bcc.webp","Shen":"../game-assets/images/2b850deb312a5d1819c99207.webp","sp_98":"../skin-art/63/63fd73640184e9ac1b41cfd39053b3bcf45dca9e0f84af8f007c7dfe520af1b3.webp","Lux":"../game-assets/images/60c2eaf854f9f6117ade4539.webp","sp_99":"../skin-art/45/45eb4e82d1031b5f24fc2c266c4d9007525a51741980e9d445e63473153d4d73.webp","Xerath":"../game-assets/images/5cfc4447fb57c96b535f6b34.webp","sp_101":"../skin-art/64/64250f6582e8ddd52b268e6a4e9f244d976048f7b3d6b85317052a63ad87c96b.webp","Shyvana":"../game-assets/images/368b4447f2d4259a69915d6a.webp","sp_102":"../skin-art/61/61a3afc211df64ea4edd332d31c68b2e28721a2ba7bd7bd9fded800383a101d8.webp","Ahri":"../game-assets/images/d4cd14cf7c4cefad9842935c.webp","sp_103":"../skin-art/77/77597cf83a123db18c97ef40db15edabe1acde444ce352dcaf82569d09b046b0.webp","Graves":"../game-assets/images/a52c4a6ec179ed9770625db7.webp","sp_104":"../skin-art/83/832537c958e0c6e5bc93acd85c5fd778ec421a53a46db1bf3a8b79fc3ac73a47.webp","Fizz":"../game-assets/images/75b5fc739089161d745c8de2.webp","sp_105":"../skin-art/56/569af056315e0005f48a642e8beee6d0dd8e58f3a2d243d255b336cec7545e75.webp","Volibear":"../game-assets/images/9fdf46536e12618372174d6a.webp","sp_106":"../skin-art/25/2501c6556d186d80c06376b3904b897ba3dc46ffb4aed5c60023dffe41f5a674.webp","Rengar":"../game-assets/images/75a7245a2745dbd2c88f81af.webp","sp_107":"../skin-art/15/15c0ec20a32340a520a2cf3d7833a7cedd43b43a11d24bcb1e8e9b7c5520b319.webp","Varus":"../game-assets/images/d07b6e18a76a49d9b593acdd.webp","sp_110":"../skin-art/a4/a441dc0d8b314d747af835c85fd9c3439010856fe0489ed9fc8905e015f2e2b6.webp","Nautilus":"../game-assets/images/5caf68d35492575da0b361e8.webp","sp_111":"../skin-art/ff/ff87c9a2cb0f892f85b688015aff97ab13e37a38ad31037036d54b69f82cdfad.webp","Viktor":"../game-assets/images/a977e774c6570e701b305a38.webp","sp_112":"../skin-art/0d/0d999e5aa98a5e1e567b14c5dee47ea26da7ccac55a5673c90da10a0c46acb36.webp","Sejuani":"../game-assets/images/0363c6a72ceaa8bf984579a0.webp","sp_113":"../skin-art/e1/e1b261cf37d21d6a314e3cae7b44c81dfc93af53c4d17cfd6d68649689c244b6.webp","Fiora":"../game-assets/images/79e684c5b2a81cc70546e34b.webp","sp_114":"../skin-art/32/3274adc2b703d8c69a5b225d0ecec9610ce0fac95e40cb70c2b22af852fe558e.webp","Ziggs":"../game-assets/images/36ad3af658985b506a880717.webp","sp_115":"../skin-art/48/488c7e9c980bfb71442c7921ac4f9ecbf9af0dda4fe3219eb00c383b0340c860.webp","Lulu":"../game-assets/images/53f31c2bebcebd971a67110b.webp","sp_117":"../skin-art/9b/9bf875e6fc900da46352e11941feff74c697dce73433d2226dcaa57bb79d52a4.webp","Draven":"../game-assets/images/3c035b9563640947b160ebd6.webp","sp_119":"../skin-art/ef/efcdfa844ba792212a13b4b7cb8c55922922cda617adad90565924e61b5d814a.webp","Hecarim":"../game-assets/images/d53f93463a2588d67fb7b282.webp","sp_120":"../skin-art/64/6431bf5be3b7468dc0798319124ed2e6959e9e260ef1db7092f431075ca3d980.webp","Khazix":"../game-assets/images/7ebf6c8df2e41115f7289c55.webp","sp_121":"../skin-art/34/348ba6f2df2cbacae151cc6173662fef33bd8bc679e684d60cbe3ec89544844f.webp","Darius":"../game-assets/images/9a3a9f62d8fd4f9b572ae28c.webp","sp_122":"../skin-art/d2/d20c55e2d0e3720895783e7fab64a42baacd5b1172bf5befc4d23b903085104b.webp","Jayce":"../game-assets/images/def83663fd8e936febde114b.webp","sp_126":"../skin-art/cd/cd99b725f5ce83c42a7a2f58d17e200876015ec8deb90380dc5363d52825a964.webp","Lissandra":"../game-assets/images/0b01fcde3f8f7c022a9d9f94.webp","sp_127":"../skin-art/0e/0e7ed2934810d8adeb1d4acf3f2f32ff7b5f00432af5b7ccefc55a09e7ab8358.webp","Diana":"../game-assets/images/273ef2be88e3d7259876967b.webp","sp_131":"../skin-art/0c/0cd5788932b3b446d234b6bbb64027148cca640fd0c921e142dac03562454fb5.webp","Quinn":"../game-assets/images/d6b86c0b2172a4016f806266.webp","sp_133":"../skin-art/60/603b9d1964f6d0f890c65a3e4b9ff7265a84b21f818ae959306d60c1d5be1ab4.webp","Syndra":"../game-assets/images/74052b2a06c10c6fefda750b.webp","sp_134":"../skin-art/ad/ad61689d3c95fc2d2e5342e212b482f4a03d2faf975bb0a0203743ca7185e2eb.webp","AurelionSol":"../game-assets/images/5749a5e667be1447761d9b00.webp","sp_136":"../skin-art/18/18d3ef7e814a1504c93768a54873598c36dd2f7211a6955ad540707f21148ec7.webp","Kayn":"../game-assets/images/c8495b72be42f1e3daaa4c78.webp","sp_141":"../skin-art/2f/2f9ec30b5330a5268a95e659722552e5e5b4774458f8979d7177939ab65ee094.webp","Zoe":"../game-assets/images/478f29abda917746ba076515.webp","sp_142":"../skin-art/67/6769d99bbce97f060dd7ac3867d51465d3853c1d1b0ae242d3482240d0dff8c0.webp","Zyra":"../game-assets/images/4e4acdf1b21ffb67ca1a4678.webp","sp_143":"../skin-art/e9/e985aa179e4ba7a3800a921c82d96811b9469af36f8de2c620b9fe8184e747f6.webp","Kaisa":"../game-assets/images/4651faca937c3d0d7b5b2299.webp","sp_145":"../skin-art/2f/2f7a715a631dea3d7a11e788a119de9f081baefd906186848ef6f140046ba5bf.webp","Seraphine":"../game-assets/images/6ec49877620da4df92a5c59c.webp","sp_147":"../skin-art/f3/f3e22d8544de13d7a5bfba9b1b4ba735cf25d0ffab13a28e0de4d45fc4984d3a.webp","Gnar":"../game-assets/images/666e420e96956799fe05e756.webp","sp_150":"../skin-art/00/002b6d639a41b4ea2b387c771e86201b2f79378ece5f15f46e8fbc2ce51df9e6.webp","Zac":"../game-assets/images/11ffe4887060fb83f81310b2.webp","sp_154":"../skin-art/81/81c9f94e1f08bed61f1b832df754254d26a5de670e8b33de9cf7cba47d748ce4.webp","Yasuo":"../game-assets/images/4027b8aacf03db3f8a1ca5f6.webp","sp_157":"../skin-art/1c/1c525e8256bd37cb9f96fa3110318c59baf1a33d3d749165598976e4a0d8925b.webp","Velkoz":"../game-assets/images/1300ee2e67f6733fef6c3c82.webp","sp_161":"../skin-art/33/33987fbc1175a325c6f183287cdb30872f8d56a1ba1ea8b70a91828e6cd99850.webp","Taliyah":"../game-assets/images/341922ac9a3f7061c574ddaf.webp","sp_163":"../skin-art/d9/d920076d94111d3162a4c742c2db232fc24c10a925351b29667a962aaa70a0c4.webp","Camille":"../game-assets/images/0ecbba101c285765dcb8be1a.webp","sp_164":"../skin-art/49/49c6cf1264c1bcafaf3f8d0b708e0f1fb5eff1aa48dd0854a5161fe788a45cee.webp","Akshan":"../game-assets/images/1fdbe04c4dc2fd44f5855f50.webp","sp_166":"../skin-art/e8/e81b5de7b49ff55747fae1a770910a11801d4a196a9316ac557a460a6f37b398.webp","Belveth":"../game-assets/images/d295b7931a2359bc3c929bbc.webp","sp_200":"../skin-art/33/33d982b346c1582b28c86d46b55bd447224039308052d2485edf9b7e449e737d.webp","Braum":"../game-assets/images/5908a9132b77b740594c808d.webp","sp_201":"../skin-art/b2/b26089ee0a2e858fc2c6a8f7194bb732204090c878bc27b17cac2e410694f5e5.webp","Jhin":"../game-assets/images/880da4cda690ef827befd00e.webp","sp_202":"../skin-art/61/61a1666e6d78c64cd8ba4ede6ab97bf42bb40fe52cb4106e1496431a4128bb50.webp","Kindred":"../game-assets/images/715b98fa50fcd5c936c124cb.webp","sp_203":"../skin-art/cb/cbd823c40610ef1dacc5ca1e95358650e475410f715eb3d29a08699147b1d7dc.webp","Zeri":"../game-assets/images/626009acc662491913982e71.webp","sp_221":"../skin-art/ec/ec532346da35042572169ae3c84464d3013e624cc686a66e14941d496c4a53a1.webp","Jinx":"../game-assets/images/a6c66bc7422d550aab1c9a10.webp","sp_222":"../skin-art/34/34983956465958e842d3afbc571b81bdad5772664065d655a8022d94199ed287.webp","TahmKench":"../game-assets/images/a294b954d61981cf1e502718.webp","sp_223":"../skin-art/10/10910304c8ffd2afa6a3f3aa6f70ce73102f843cb09747f6a4fe974d160719ae.webp","Briar":"../game-assets/images/c8b2d0f57b8ae25ebc5825c1.webp","sp_233":"../skin-art/12/12eb05d1c9229ed07aec1f6f0ba85f14c2b3bd6b24e1f24db4d84f6396b0d2bb.webp","Viego":"../game-assets/images/554579ffc0bc6954656799a8.webp","sp_234":"../skin-art/d7/d732d9bfc76a2813c573875cd2cf612add8dcbbebb59d647d0ed761b2ab0a4a4.webp","Senna":"../game-assets/images/a1308a3cc051afe9ba49326c.webp","sp_235":"../skin-art/0d/0d27293ede28d9fb0c8f3948dc19dd4a4f0efd67be640aafe3a85c4a8b7273de.webp","Lucian":"../game-assets/images/fd2e34bfe9719e31adcb4b72.webp","sp_236":"../skin-art/d8/d85f19b9c0fddaeb4ad4c51282bcfeea51c07053fd2f32c66824266e4645a14c.webp","Zed":"../game-assets/images/de3354329e436b4c7369fd05.webp","sp_238":"../skin-art/77/770b782d16b0a1e61683200913de6637a9bd837536a38e9e1f54f7729e065b41.webp","Kled":"../game-assets/images/2df1163b93f6733ea50b1627.webp","sp_240":"../skin-art/ed/ed1045cbedd40a7e8ac9916df903b46cbf018767ed4d1d9b8905d88858a2c097.webp","Ekko":"../game-assets/images/78fbdf03287782522a9da400.webp","sp_245":"../skin-art/12/125ee340ad1874072718b009f0c6c9e249841b7b589ce99dcf4351c93ba18e99.webp","Qiyana":"../game-assets/images/028c2c2d1337de4fa39a3f1c.webp","sp_246":"../skin-art/fb/fb804263319c21d3cab3ea871cc298ea8425a8aef2d3bf27496934abaf5592dd.webp","Vi":"../game-assets/images/fed40865f173b72e28f3c87c.webp","sp_254":"../skin-art/d5/d5d573cbbbcaf974c7397a65b618f8bf2233b31cc5dbdcfcd1bd992d7b7cc507.webp","Aatrox":"../game-assets/images/7b582149226ccc4eea7b75c4.webp","sp_266":"../skin-art/cc/cc6aa3284018643515faf0d746181f98870dfa9ffc10791dd330aa0e8e74d2c8.webp","Nami":"../game-assets/images/d79fabce45d88c55f2b4f375.webp","sp_267":"../skin-art/be/bee1b878fcdbcae5cedccdab9c3c4b6a27d306bc62c4a77a8d94fc15084871ad.webp","Azir":"../game-assets/images/40aa7ed016421950ab96d0b3.webp","sp_268":"../skin-art/b1/b1afdcc90c0aa71503e440c5240048fbd54595e35eda9d153428b1f1358d34ba.webp","Yuumi":"../game-assets/images/65098068d9610ab00910c701.webp","sp_350":"../skin-art/8f/8fbe91fe3d52c3dd76ec03911702e7560a52a3f43fb94d7967c9bcf5d2d40218.webp","Samira":"../game-assets/images/7708b8cee646ed27fe40043f.webp","sp_360":"../skin-art/f7/f7cf941bf36a2dcb03b2f369277837bd87771eef2b69e197848fbf27e0739268.webp","Thresh":"../game-assets/images/cab719ef9d30066d342a54f1.webp","sp_412":"../skin-art/04/04404b7ffe3b6d383f8bf7ae53c83020fb7634997893522beebdbe6374b3a00d.webp","Illaoi":"../game-assets/images/57c07bdd63445f6a3f064024.webp","sp_420":"../skin-art/42/42562322e314d5cb4e6873bf8705d161f253cb8662004f18e3a26d61fd25c94c.webp","RekSai":"../game-assets/images/ec7d292e97d9bfffb7bcd136.webp","sp_421":"../skin-art/9f/9f8c881456edfa157465e8f76b6028a9e5d34f33b89b366ca5109489eb1a0f69.webp","Ivern":"../game-assets/images/b913317de93888237b5be470.webp","sp_427":"../skin-art/5d/5d286cf461dcf772658a6ce6caddd90b64815415473e8655b15666c9d4b0b246.webp","Kalista":"../game-assets/images/54a06e8b4f768bac3a27b550.webp","sp_429":"../skin-art/54/543e3c89a218270d6456b26205b7404b7d32c3c310822c52bc551eb7ce393f96.webp","Bard":"../game-assets/images/6bd75b8526985c5b1ab35cbb.webp","sp_432":"../skin-art/44/44fac7d3cfeea13313ec094c39effbc40b6b3aa0bfd0df135562a13cd813efe1.webp","Rakan":"../game-assets/images/5102660f9af8d269e9777ddc.webp","sp_497":"../skin-art/02/0211f1d272050df6d92e870601681059b5a05097d2bdc0a2328cc43988ae32cb.webp","Xayah":"../game-assets/images/0e69cad7998e015519eedfa5.webp","sp_498":"../skin-art/ef/efb90be89825e84977b87767dffbe28e0c5283332cca1356fa86a666615c5f6c.webp","Ornn":"../game-assets/images/791917d5690bdaaa61395d00.webp","sp_516":"../skin-art/89/89c8cab36c2efe0153f73958a6beb76e65d85cf77c822eab469f2369bbe29645.webp","Sylas":"../game-assets/images/226a3935597c9d9d81fdbd59.webp","sp_517":"../skin-art/01/013a9f4c9b9fd3ec7a2357ce8a2863e77310878709fc2bd47adeace40e85e649.webp","Neeko":"../game-assets/images/21006985955a95ba4f04ec14.webp","sp_518":"../skin-art/4a/4acf563f7389ec672eeea8e04fca38fc70e69bacf5e0f7d5d5a71c7bf50fb95d.webp","Aphelios":"../game-assets/images/2bbab5e28de313404a3a3c87.webp","sp_523":"../skin-art/e4/e4e0d0741c794d120a0bf4658d348f697424041ae7e0f1d16195faae5ad84f0b.webp","Rell":"../game-assets/images/1a2b5c1f24988bf138c18f45.webp","sp_526":"../skin-art/45/45aec51f640fc868bf02d47efd8f933075a4935a80d8e90cdc726bdcc79d88a9.webp","Pyke":"../game-assets/images/c2f230f431138e25a2f63726.webp","sp_555":"../skin-art/e2/e2e3c82258952be1b79f71b5c6f40e42338833a67f1a31cfd7ce456d44df9bcb.webp","Vex":"../game-assets/images/4f23dcb5db396eacc6ec292d.webp","sp_711":"../skin-art/ed/edcaf9cbf6e016c957be5f2c2f3b01a4ccb09bce71402af6f2812cafc296fea5.webp","Yone":"../game-assets/images/5be78edf98ef023491ccb51d.webp","sp_777":"../skin-art/b7/b71e70a54c731cb8a9fc1cb0451d47308756b8031fb62cff871d051e0f753843.webp","Ambessa":"../game-assets/images/c2fd804bbca50e37737968e1.webp","sp_799":"../skin-art/56/56471a0fe17e67b8bdaff69af422788dc66f7a7f5a0718d5626164592f888628.webp","Mel":"../game-assets/images/b2661b93bd0f16c6d7411d93.webp","sp_800":"../skin-art/9f/9fb99e34908abd7b856d2f93cdcebb22e844efa27e5ec1f6ebfd31884928694c.webp","Yunara":"../game-assets/images/19c71c05db88aaf9d83c09c1.webp","sp_804":"../skin-art/8b/8b1f7ef11f5277368666d2f71ec255f4216dd32b043b236dc65b57ef3e6b5366.webp","Locke":"../game-assets/images/1934e77c15de2e8937798ce6.webp","sp_805":"../skin-art/9b/9bc6f393ab21390510c49d2c77219b5c02f980f2b764c62bc5ba10e4ca6629dd.webp","Sett":"../game-assets/images/d4fcc99d1a03b157bd2aacc1.webp","sp_875":"../skin-art/dd/dd95a9dc0857e18b0571efcbaa63938024f2f53ad39bb5d4565ffdd9ef189eb0.webp","Lillia":"../game-assets/images/d89215c49310c4a23ff3798f.webp","sp_876":"../skin-art/f2/f2147887a5e8762d1be4d4f0255dfa6bc0466532f4feaedcee8506083051d0c1.webp","Gwen":"../game-assets/images/461f19f677718eef09759414.webp","sp_887":"../skin-art/45/4550009aac95f4860d3c21ed92a1609e3a49afc51eab2a74c12d289a0efa5d7a.webp","Renata":"../game-assets/images/6368619c7a33eb6c3cd7c531.webp","sp_888":"../skin-art/0d/0d0e8b8a07e3434f71078b90c5188b697401724258594a2758ba787b5d5afdcc.webp","Aurora":"../game-assets/images/1cde361c89c16af7441eb1bd.webp","sp_893":"../skin-art/14/14893c9d1c1e7af0721b86ef1bd10be7a65f181a84e8fae2590709fb7b4adc0d.webp","Nilah":"../game-assets/images/f52349655fd1acd6ccc4fc6b.webp","sp_895":"../skin-art/7e/7ebebb948ebd53800189f99b009ae4196dcca1fa2b1fc9cacc128460c60eb182.webp","KSante":"../game-assets/images/85f2b02a45fef1714e7b8de5.webp","sp_897":"../skin-art/85/851f91bbeacfba93f50cdd757a0c43736fbf5d08f227e3803dbb68375852eac5.webp","Smolder":"../game-assets/images/655dca1061d60a40f4922136.webp","sp_901":"../skin-art/29/29610f1847720eb3ca1da29702baf34ef153320b92af84798d148d1b82ae737f.webp","Milio":"../game-assets/images/db33f45620d0ff3a3f63c1a7.webp","sp_902":"../skin-art/c9/c99af3f476570d2e596e9c329c8df0ad1104a650e85a643bd1380aad1b9fe898.webp","Zaahen":"../game-assets/images/4e3b583ed1686492784eae4e.webp","sp_904":"../skin-art/07/079109bb9a6feba73ce813a689576c3b97f5e59044a6ae4f876bbc0082c00724.webp","Hwei":"../game-assets/images/995094fb95017d1e19c217c4.webp","sp_910":"../skin-art/02/0229f055861d3606813c6c671572512d3b62ab48079f0acb1aeffb393f5d660f.webp","Naafiri":"../game-assets/images/1574331702c55de8a7a88e28.webp","sp_950":"../skin-art/1b/1bd6359950ad25f27b84e2a07b896f845ef2aba098aa41bbd10ab52b84e6de95.webp","item1001":"../game-assets/images/359cede52f9e4e80a6337d4a.webp","item1004":"../game-assets/images/49e9da075344598d22c487ac.webp","item1006":"../game-assets/images/5817ca043c567ea4062f2bff.webp","item1011":"../game-assets/images/89fed9f94189f5334decd914.webp","item1018":"../game-assets/images/033c6dcdd7e82790fdb8b4f3.webp","item1026":"../game-assets/images/39f0c22f601b1d58e6a1d918.webp","item1027":"../game-assets/images/54b974399b374976cec9d25e.webp","item1028":"../game-assets/images/296585164b0017c267b0486d.webp","item1029":"../game-assets/images/c5907d736b504bf2ec6c7afc.webp","item1031":"../game-assets/images/daccdedbd0b77042e3a4ef1e.webp","item1033":"../game-assets/images/b510da5d363f22962fbb324e.webp","item1035":"../game-assets/images/5f0604d74ed97eca3eff83b0.webp","item1036":"../game-assets/images/d69b0437cb690f96fadd57bd.webp","item1037":"../game-assets/images/e2cbf589935ab0c836dcd397.webp","item1038":"../game-assets/images/e1ec3bacbce4c4cab7fdfca0.webp","item1039":"../game-assets/images/5248aa024e270a508c13fdd0.webp","item1040":"../game-assets/images/09cb4cdcd6bed259250758c1.webp","item1042":"../game-assets/images/7860a29d82f037f0b286dac1.webp","item1043":"../game-assets/images/bc897d2ff880cf248849423a.webp","item1052":"../game-assets/images/72887b18658cb96487bdcb25.webp","item1053":"../game-assets/images/1a5af85269ea5b9f26c81c3c.webp","item1054":"../game-assets/images/ff638c28ff75c6c1dbe6c9eb.webp","item1055":"../game-assets/images/0dcb6449eb3552d22731720f.webp","item1056":"../game-assets/images/c56544b3a481379bfa91997b.webp","item1057":"../game-assets/images/8111b13b0f4b3331e7233047.webp","item1058":"../game-assets/images/1115303287b7c878c07865ff.webp","item1082":"../game-assets/images/d885f74f06f54b6ffe1619f3.webp","item1083":"../game-assets/images/a30fbd6b525391017175cdd5.webp","item1086":"../game-assets/images/5e3f90a8c40c8646eb8c5358.webp","item1090":"../game-assets/images/b9a9ca5b12dc163f39563bcc.webp","item1091":"../game-assets/images/b9a9ca5b12dc163f39563bcc.webp","item1092":"../game-assets/images/b9a9ca5b12dc163f39563bcc.webp","item1093":"../game-assets/images/b9a9ca5b12dc163f39563bcc.webp","item1094":"../game-assets/images/b9a9ca5b12dc163f39563bcc.webp","item1101":"../game-assets/images/04c57d34eaf951af88dfa357.webp","item1102":"../game-assets/images/320f3056e22077c315a58345.webp","item1103":"../game-assets/images/8109870fe6f031de7b6384e0.webp","item1104":"../game-assets/images/de754ce223e5323b28f8ee5f.webp","item1105":"../game-assets/images/8109870fe6f031de7b6384e0.webp","item1106":"../game-assets/images/320f3056e22077c315a58345.webp","item1107":"../game-assets/images/04c57d34eaf951af88dfa357.webp","item1111":"../game-assets/images/74aed917858488a2d289d7b4.webp","item1120":"../game-assets/images/1130c02e80aacc5458b97a3d.webp","item1200":"../game-assets/images/54718d39fa93e6260a611f2c.webp","item1201":"../game-assets/images/40fad94bdc3f68d8cddce631.webp","item1202":"../game-assets/images/90b3d96e828b0a6f5695ef97.webp","item1203":"../game-assets/images/0bb915dd8423f49bc17c2332.webp","item1204":"../game-assets/images/30c78cbacc1dd3577772e1d9.webp","item1205":"../game-assets/images/b9a9ca5b12dc163f39563bcc.webp","item1206":"../game-assets/images/4e7c25b1cdc52612413bb555.webp","item1207":"../game-assets/images/52395680209097a6bde36419.webp","item1208":"../game-assets/images/a9b63c969cbab0cb5451910c.webp","item1209":"../game-assets/images/87c9b8905946850f2205ea02.webp","item1210":"../game-assets/images/039e9831f78dc7b5a8b96d10.webp","item1211":"../game-assets/images/796e0fb81ba20a830a766c43.webp","item1220":"../game-assets/images/6e836b4d610b546944c73e3c.webp","item1221":"../game-assets/images/a2b4d376f568fb494de7b37a.webp","item1222":"../game-assets/images/4b322d0f426cf3deb96bc9f3.webp","item1500":"../game-assets/images/81d9309e3780df44706a8c75.webp","item1501":"../game-assets/images/10822716fafeea0afcc6359a.webp","item1502":"../game-assets/images/b2924621e3a7e4cc4f2f2251.webp","item1503":"../game-assets/images/a95b73e013411c3a1448b4f3.webp","item1504":"../game-assets/images/f927e7d4bf94c0769774c1cd.webp","item1505":"../game-assets/images/b2924621e3a7e4cc4f2f2251.webp","item1506":"../game-assets/images/b2924621e3a7e4cc4f2f2251.webp","item1507":"../game-assets/images/ec81653acdfecaa354022bbb.webp","item1508":"../game-assets/images/94bd8abe1338662228b87825.webp","item1509":"../game-assets/images/aaabe4d72cbaf63410bbd3e2.webp","item1510":"../game-assets/images/9e17ec57f22259d9535d29fb.webp","item1511":"../game-assets/images/d7ec037ec644e3ed446243ad.webp","item1512":"../game-assets/images/006140469ce30866e1bd7f9e.webp","item1515":"../game-assets/images/f927e7d4bf94c0769774c1cd.webp","item1516":"../game-assets/images/af0b2377b5a87945d00341c7.webp","item1517":"../game-assets/images/af0b2377b5a87945d00341c7.webp","item1518":"../game-assets/images/af0b2377b5a87945d00341c7.webp","item1519":"../game-assets/images/af0b2377b5a87945d00341c7.webp","item1520":"../game-assets/images/ec81653acdfecaa354022bbb.webp","item1521":"../game-assets/images/10822716fafeea0afcc6359a.webp","item1522":"../game-assets/images/f927e7d4bf94c0769774c1cd.webp","item1523":"../game-assets/images/ec81653acdfecaa354022bbb.webp","item1524":"../game-assets/images/edb4bd55139b6e6d8f104fb5.webp","item2001":"../game-assets/images/cc79e7d85165f3b6d1ce7a1f.webp","item2002":"../game-assets/images/93ef755959b990f08b3ced26.webp","item2003":"../game-assets/images/fd82c25e6957814aed8fc703.webp","item2007":"../game-assets/images/bd54a72767c94072716525ab.webp","item2010":"../game-assets/images/2d9cad90feba59b5018daac7.webp","item2015":"../game-assets/images/e38aa29c018a5b4cc6ffc109.webp","item2019":"../game-assets/images/1aafe63df1aedf73a62fd84e.webp","item2020":"../game-assets/images/8a898539c664e493a01bd0fc.webp","item2021":"../game-assets/images/429b0d31323b89a126e4d962.webp","item2022":"../game-assets/images/5b0e631f94a33d27fd2fb931.webp","item2031":"../game-assets/images/7b1760a4064e019753c292a7.webp","item2033":"../game-assets/images/14930eb8cbb518bbfb632f9f.webp","item2049":"../game-assets/images/7085fe3f1c49e7ea643e9bf7.webp","item2050":"../game-assets/images/796cc32b57e0face778ea87c.webp","item2051":"../game-assets/images/443ffc0b4c9f136410881a37.webp","item2052":"../game-assets/images/7ca5b280209725732c22f570.webp","item2055":"../game-assets/images/18853b9438efa1314513344d.webp","item2056":"../game-assets/images/9416ccff2f4346a7b6b808fa.webp","item2065":"../game-assets/images/0101aaa83c2b89cac6ff9740.webp","item2138":"../game-assets/images/b2a95dab2f348b43844105e7.webp","item2139":"../game-assets/images/7b54109084ca49130cff72eb.webp","item2140":"../game-assets/images/788f3a97e64c6b17c0d8c8a3.webp","item2141":"../game-assets/images/8348b1a8ffea4adf8684a524.webp","item2142":"../game-assets/images/e9ee2581b7cb96af63551d11.webp","item2143":"../game-assets/images/37ac7bf4cd362968dcbdd832.webp","item2144":"../game-assets/images/ec70f0ef3ef26fb64b45b84b.webp","item2145":"../game-assets/images/908b255ca3ca78a83217bbc0.webp","item2146":"../game-assets/images/908b255ca3ca78a83217bbc0.webp","item2147":"../game-assets/images/908b255ca3ca78a83217bbc0.webp","item2150":"../game-assets/images/06c6681d425cfe1237b2e60d.webp","item2151":"../game-assets/images/768d341d9e1acec4fcfaf12a.webp","item2152":"../game-assets/images/82f5a2c823a2d0be1cbdcae1.webp","item2161":"../game-assets/images/e9ee2581b7cb96af63551d11.webp","item2162":"../game-assets/images/37ac7bf4cd362968dcbdd832.webp","item2163":"../game-assets/images/ec70f0ef3ef26fb64b45b84b.webp","item2403":"../game-assets/images/29aee33193a6a2ae7eec4811.webp","item2420":"../game-assets/images/9b5ed604bf94cf5647c21d8c.webp","item2421":"../game-assets/images/5e528e9cd139af41d6522fca.webp","item2422":"../game-assets/images/56cef6a3b8394dcdaf8b5278.webp","item2501":"../game-assets/images/11fb72065d12fad7096252e5.webp","item2502":"../game-assets/images/6122648221cb014a30343faa.webp","item2503":"../game-assets/images/537ad9ea296bf0802ec2e650.webp","item2504":"../game-assets/images/a0db16ce0abd04337def6713.webp","item2508":"../game-assets/images/e8c7e211e1f066a1300ed661.webp","item2510":"../game-assets/images/7c30d1b8cff94215c8424122.webp","item2512":"../game-assets/images/c10cea8035045cb2f79211d0.webp","item2517":"../game-assets/images/1d03508ffe88cbfe3c9d236f.webp","item2520":"../game-assets/images/ef7daa82f93d99e648c27f6a.webp","item2522":"../game-assets/images/7d4c9468e19810bb2bb37250.webp","item2523":"../game-assets/images/97d95b6bf139a7d19dba4cac.webp","item2524":"../game-assets/images/5cb0569c3ebb450411bd6bc7.webp","item2525":"../game-assets/images/7a61415acd6373eda23f3869.webp","item2526":"../game-assets/images/78605748d2433e87b90bdd86.webp","item2530":"../game-assets/images/02082093d9998f441c8b7b54.webp","item3001":"../game-assets/images/e8c195e6392e98dded8710a0.webp","item3002":"../game-assets/images/ba0e2dfd0af51553de578256.webp","item3003":"../game-assets/images/689f1cc293151da83efd30ed.webp","item3004":"../game-assets/images/d4f4d397df9ab888e358eb40.webp","item3005":"../game-assets/images/a0ec34f70caede32ebc95472.webp","item3006":"../game-assets/images/fa54f6f7dd702d46148c866c.webp","item3008":"../game-assets/images/13f21f25a579ef5194168097.webp","item3009":"../game-assets/images/44765452fb77dcde9533fb3d.webp","item3010":"../game-assets/images/952b69706567f55bcbc66747.webp","item3011":"../game-assets/images/a1e3160a7f4db89bb57e2a52.webp","item3012":"../game-assets/images/71938aa9edebfea2babbe93d.webp","item3013":"../game-assets/images/c9a058d90fd1ddb66c1e024a.webp","item3020":"../game-assets/images/dbdcc3b8a1e7ef87f1739ff8.webp","item3023":"../game-assets/images/1e1e57c754511fbdd438e6c9.webp","item3024":"../game-assets/images/45be04107f342b41fcc7bbc4.webp","item3026":"../game-assets/images/bc6a18690fb1e0894b25e15c.webp","item3031":"../game-assets/images/73920f2b451c9917b92f8d95.webp","item3032":"../game-assets/images/2949f45a7f244f5e8b734c0d.webp","item3033":"../game-assets/images/76e20f94084081ae9985ba19.webp","item3035":"../game-assets/images/8ab4ef94415f7c87aafedd04.webp","item3036":"../game-assets/images/64e61c36a23353f0f3aafbd8.webp","item3039":"../game-assets/images/d21420a3845cc3a0e824e70a.webp","item3040":"../game-assets/images/3d2c84c7e95d1c7450fb9414.webp","item3041":"../game-assets/images/4a0c488d6d33f679ca0633bf.webp","item3042":"../game-assets/images/dc4d83af35d5694e92c26a56.webp","item3044":"../game-assets/images/ce49aff3e8bec1926c714b7f.webp","item3046":"../game-assets/images/e2fdac591adcb37ef9a55c07.webp","item3047":"../game-assets/images/890208db6d50c79e19e4ee24.webp","item3050":"../game-assets/images/8906e0d72e43b596be42915a.webp","item3051":"../game-assets/images/eb711ab277001443f72bbacb.webp","item3053":"../game-assets/images/42df8a4d615ea0fab0227413.webp","item3057":"../game-assets/images/a4fe2b078f0b3aa55d344f84.webp","item3065":"../game-assets/images/28a42fb124322db7ea840c9f.webp","item3066":"../game-assets/images/4200c2d17748720e3ac86396.webp","item3067":"../game-assets/images/7b5eb09c428d16a04a0b7631.webp","item3068":"../game-assets/images/27190a97e4f804b530ad6451.webp","item3070":"../game-assets/images/4cf83fa3b6d343fe3aefb5a7.webp","item3071":"../game-assets/images/a31e4cf5292f01b912ee5005.webp","item3072":"../game-assets/images/3e48c99cee62e336e18ae583.webp","item3073":"../game-assets/images/10f5bd21804c65dcdc386af1.webp","item3074":"../game-assets/images/0e5a2b6211eff5abee22a0a5.webp","item3075":"../game-assets/images/0ae4461a3060f092df53ba84.webp","item3076":"../game-assets/images/4f68db330bce0f6bc0b6f0fc.webp","item3077":"../game-assets/images/ea25752cda84ab60a5932120.webp","item3078":"../game-assets/images/f5a546961e58607fa858fb83.webp","item3082":"../game-assets/images/b37caafb931a69bc5e9fb495.webp","item3083":"../game-assets/images/c210ba596416c0d42c38522e.webp","item3084":"../game-assets/images/f26912d8380f4785e7742b0c.webp","item3085":"../game-assets/images/997c2f7bb6ac43ec2140f865.webp","item3086":"../game-assets/images/9f9129c9aaa3ef3597fbbd51.webp","item3087":"../game-assets/images/4bfce57a48f1855ac450c99f.webp","item3089":"../game-assets/images/881db9e3c6c37368e055c6a1.webp","item3091":"../game-assets/images/4de7cb49e261e26cb4f341df.webp","item3094":"../game-assets/images/ce044e83fd6968d0f68300c0.webp","item3095":"../game-assets/images/10642b93807fbae6cb283691.webp","item3097":"../game-assets/images/10642b93807fbae6cb283691.webp","item3100":"../game-assets/images/859019ed4ef7aae74d61e396.webp","item3102":"../game-assets/images/56aa8b06f1dcfde31ddc548e.webp","item3105":"../game-assets/images/878707927b1eac35c47da567.webp","item3107":"../game-assets/images/24cfc73a55b6c963ee0eb9ff.webp","item3108":"../game-assets/images/c4da00f5fe7211d9934edb8d.webp","item3109":"../game-assets/images/0f20e99b9c80a85ee8c9c633.webp","item3110":"../game-assets/images/6b71172984774864660b8de4.webp","item3111":"../game-assets/images/9c8f1d435eb67e342987110f.webp","item3112":"../game-assets/images/e25299937a869c26dc3985e7.webp","item3113":"../game-assets/images/1a3ed4b45f889dc1007997c1.webp","item3114":"../game-assets/images/ba76eb746ea0ab99e5d27a5f.webp","item3115":"../game-assets/images/2820ecbbef9071e8743580c2.webp","item3116":"../game-assets/images/cae50246c6f9e923a1f45344.webp","item3117":"../game-assets/images/6eedb741cba3705aa8646fa7.webp","item3118":"../game-assets/images/e7439eb5fb5b1897d4467e85.webp","item3119":"../game-assets/images/717001f4702a6dc87a1b40ba.webp","item3121":"../game-assets/images/aff2810b2e96e64c2c88d1a7.webp","item3123":"../game-assets/images/23b382f48dd1be65aac8a42f.webp","item3124":"../game-assets/images/f67e658ce8ea1b3a26a6dec4.webp","item3128":"../game-assets/images/b2d2836ec884c3140549d60d.webp","item3131":"../game-assets/images/c7debb37b070b61c3ab29b90.webp","item3133":"../game-assets/images/a8ffa34e704198d77784b90a.webp","item3134":"../game-assets/images/e2b1f7a1927ea47f73f34f8a.webp","item3135":"../game-assets/images/7061c4c9564e3f4ebb0c9f25.webp","item3137":"../game-assets/images/33bf408e3d0569880d9a0ac1.webp","item3139":"../game-assets/images/00f3c34a26f0c547b2bcb1fd.webp","item3140":"../game-assets/images/866b5a2c379d180d88d71c64.webp","item3142":"../game-assets/images/b9c507ba01e9f52a69e37a54.webp","item3143":"../game-assets/images/f2a8dc5d9abe22e1729b5459.webp","item3144":"../game-assets/images/b028961be209cf7c78282dd7.webp","item3145":"../game-assets/images/8fd99b05f9393829193431f0.webp","item3146":"../game-assets/images/6b18390b519c44c54bbbb825.webp","item3147":"../game-assets/images/4f75fd4b2ae0c8bddfe04524.webp","item3152":"../game-assets/images/017f5e5786de44790ca55a6c.webp","item3153":"../game-assets/images/d80e1dc4033ca0cba39e18e7.webp","item3155":"../game-assets/images/d9ccc3ec8f4bd872f1cec7f5.webp","item3156":"../game-assets/images/31edb00860d4c4a7fa3495f3.webp","item3157":"../game-assets/images/2adecf3b3a369afed6073c74.webp","item3158":"../game-assets/images/d09f7dc7f7884c049d086a6f.webp","item3161":"../game-assets/images/be4dce07d381b49ae087cff4.webp","item3165":"../game-assets/images/8f07f19ff38385742a5dfddf.webp","item3168":"../game-assets/images/72b66ab45077d210dda538b8.webp","item3170":"../game-assets/images/36dda6a63819664c96ede7b4.webp","item3171":"../game-assets/images/249cac246f4e371197f8d558.webp","item3172":"../game-assets/images/f70ace5d7be55974630643a4.webp","item3173":"../game-assets/images/a97f80d2d358c2fa85f8957f.webp","item3174":"../game-assets/images/8a6798654cac69ebd18f63ea.webp","item3175":"../game-assets/images/5d722438c4aa02a0b77a2bca.webp","item3176":"../game-assets/images/453361fe8ca334385d1e74ce.webp","item3177":"../game-assets/images/53794ab683387a7edc089851.webp","item3179":"../game-assets/images/3f478b831b74e64176017c69.webp","item3181":"../game-assets/images/7e09bf635557b00d3c7a05e6.webp","item3184":"../game-assets/images/ba92cd56e43e1ed8676a0b1c.webp","item3190":"../game-assets/images/5f59b19ab2962b6466371bda.webp","item3193":"../game-assets/images/8e583348bea426fce736cd10.webp","item3211":"../game-assets/images/b94f25bb7b0812ad5ec957d4.webp","item3222":"../game-assets/images/ae483ce188e460eafbb02583.webp","item3302":"../game-assets/images/0853ef3a63cdbe8ceccfa57c.webp","item3330":"../game-assets/images/d61a9588153d9d9a53d03f19.webp","item3340":"../game-assets/images/6fd0b44bfd55054de146c519.webp","item3348":"../game-assets/images/bdf41c721099d016d9882aa9.webp","item3349":"../game-assets/images/b39a71c507351184492d01bd.webp","item3363":"../game-assets/images/f39526250a94877901ff7aed.webp","item3364":"../game-assets/images/8cf5a57a7eb07993e0fc9470.webp","item3398":"../game-assets/images/21a4986b2d23f378833a3fd9.webp","item3399":"../game-assets/images/94bd8abe1338662228b87825.webp","item3400":"../game-assets/images/d938aaaec8c9105885a347d6.webp","item3430":"../game-assets/images/13af31467deb3c28679e52dd.webp","item3504":"../game-assets/images/eb27bb83a5bf3aad16e7619d.webp","item3508":"../game-assets/images/46a0f0622b15099d864dd562.webp","item3513":"../game-assets/images/8bed9028877757c0544108bd.webp","item3599":"../game-assets/images/47e6f952ca0746e90571cf4c.webp","item3600":"../game-assets/images/b7daa5650f4f5dd452b33f9f.webp","item3742":"../game-assets/images/38fce62f574f51bb428feb7c.webp","item3748":"../game-assets/images/6d858f3ad6ae9946fba29e3b.webp","item3801":"../game-assets/images/1e99401bc77991147604e32e.webp","item3802":"../game-assets/images/7b99f080f862fd076916eb15.webp","item3803":"../game-assets/images/950d5783b07b4880539c4755.webp","item3814":"../game-assets/images/3e6e4116bbc6f106db4b6678.webp","item3850":"../game-assets/images/fd07b45a21ad8d2284722e38.webp","item3851":"../game-assets/images/0133fde0787ca4a8091d4c89.webp","item3853":"../game-assets/images/6c9692e26ca48c60b8ccebf6.webp","item3854":"../game-assets/images/5ebca81c65c1d6ac3d386142.webp","item3855":"../game-assets/images/adfb9e1d0e3e654eba5eedbe.webp","item3857":"../game-assets/images/c3abd60ac08565b393d54c23.webp","item3858":"../game-assets/images/ba11b037a0f7f65c70b89ce6.webp","item3859":"../game-assets/images/978cc2c620c59d79843818f1.webp","item3860":"../game-assets/images/c35a4ddc7b8ffe619348446a.webp","item3862":"../game-assets/images/a417d7bd0fcc09e6574bd939.webp","item3863":"../game-assets/images/38d8f425e5f678e8c2fa07d9.webp","item3864":"../game-assets/images/adc2e43237633b5869669b55.webp","item3865":"../game-assets/images/96598e37d10675a7614714c3.webp","item3866":"../game-assets/images/a8c34cc34f2d1550e5183be5.webp","item3867":"../game-assets/images/c7dff8ac570781b9364f513f.webp","item3869":"../game-assets/images/d5baa6006f6ccb5683df945a.webp","item3870":"../game-assets/images/73a66d0eb699b3b750887868.webp","item3871":"../game-assets/images/16da7453e2a8f9605963f7e8.webp","item3876":"../game-assets/images/eaa4648bd6e5af334a918ac7.webp","item3877":"../game-assets/images/db09f092a38747a33516b912.webp","item3901":"../game-assets/images/3a9add11c88abd047e804607.webp","item3902":"../game-assets/images/e7721b970fa625582d157233.webp","item3903":"../game-assets/images/9ea0fb17fe042bb6c161d7f9.webp","item3916":"../game-assets/images/ba82ea79e32a9ec2d9bcaa82.webp","item4003":"../game-assets/images/3b1650bae28f2e84f4351367.webp","item4004":"../game-assets/images/cd196ce525a36d7861ae59c6.webp","item4005":"../game-assets/images/025d475abe0d98014f6b95d3.webp","item4010":"../game-assets/images/851f5644eb678a5da9b1310d.webp","item4011":"../game-assets/images/a2507db7d4ec418fe454f880.webp","item4012":"../game-assets/images/c23e7fb8f46f12069fd96f01.webp","item4013":"../game-assets/images/9844b68eda36fc25a5e9e7f4.webp","item4014":"../game-assets/images/3220d69ce9fbd483577728b7.webp","item4015":"../game-assets/images/1b883671df0d96b6cfa6d1f9.webp","item4016":"../game-assets/images/4160a640e5abd1c2bcbefb89.webp","item4017":"../game-assets/images/47b228359b9fed9c89a8c9fe.webp","item4401":"../game-assets/images/0d5620e2a272f152cf351646.webp","item4402":"../game-assets/images/787dde2f026d2c48aa0b5c58.webp","item4403":"../game-assets/images/78102489564b934bdaaed11a.webp","item4628":"../game-assets/images/b0955403408df18e195df78e.webp","item4629":"../game-assets/images/8010ea033740035764255220.webp","item4630":"../game-assets/images/074143d205d417d56bc06355.webp","item4632":"../game-assets/images/bd97366191d9828c005ca8ea.webp","item4633":"../game-assets/images/628689d08b9900f679d20b27.webp","item4635":"../game-assets/images/437c5da725844ab4bb8c37c9.webp","item4636":"../game-assets/images/f312e3e7e5cb15561adea221.webp","item4637":"../game-assets/images/df559f4a7e55b7fe69f3fc35.webp","item4638":"../game-assets/images/0e6f342d03720d44b4c42672.webp","item4641":"../game-assets/images/1d8ea5fa09ea5f65ab340af6.webp","item4642":"../game-assets/images/e9ad32e70a6ca23d71705c79.webp","item4643":"../game-assets/images/df83e8c992e5112acffbd86b.webp","item4644":"../game-assets/images/a4630bbf3876ae393635c586.webp","item4645":"../game-assets/images/c9fd2e3dc9e0b25fce986207.webp","item4646":"../game-assets/images/ca1027c1001e7db487a9f741.webp","item6029":"../game-assets/images/e4a10dcee129e526e0eeb074.webp","item6032":"../game-assets/images/21b2d2e93a91a372480c26d6.webp","item6035":"../game-assets/images/032c4e760b730fe541a5d8ec.webp","item6333":"../game-assets/images/7f6debe40937a286de674711.webp","item6609":"../game-assets/images/0842711b5fe8d08218ca12ed.webp","item6610":"../game-assets/images/eaab7e4a80085d605bdf9514.webp","item6616":"../game-assets/images/fbc8b65b8a56faa45723eb84.webp","item6617":"../game-assets/images/8af35b2010bef3f015964388.webp","item6620":"../game-assets/images/96ee30b771e53c248d1e7e38.webp","item6621":"../game-assets/images/f747a1b8db4db90e8d7526aa.webp","item6630":"../game-assets/images/cadccedae456be63117474d1.webp","item6631":"../game-assets/images/4bba0a4417bd6a3cb4e811e1.webp","item6632":"../game-assets/images/d12c3fb94e3831109e2e7749.webp","item6653":"../game-assets/images/df8eed544bc4dd2110b8dd0c.webp","item6655":"../game-assets/images/b8c2d16b81ee9926fcb67cc5.webp","item6656":"../game-assets/images/039bf95843bb0c4ab45371fe.webp","item6657":"../game-assets/images/25e03b015d079310d3887257.webp","item6660":"../game-assets/images/96ffbc50b16b5d70c0381a3f.webp","item6662":"../game-assets/images/3080dae8dd8defaebfd57cd0.webp","item6664":"../game-assets/images/bbe12d52600bc18496d985d5.webp","item6665":"../game-assets/images/0eaf04ff7d9cee06c8d5986b.webp","item6667":"../game-assets/images/28c4b0faa21d82a633d0f8c9.webp","item6670":"../game-assets/images/8e951963bc2bd1e1e59ed1c7.webp","item6671":"../game-assets/images/e97e75de6cd1a97a1b953842.webp","item6672":"../game-assets/images/19e211f49c7409d07148d01f.webp","item6673":"../game-assets/images/e69f40372a1ff49820ba8731.webp","item6675":"../game-assets/images/9c0c17aafec6d2d087c45ecf.webp","item6676":"../game-assets/images/05ab508f05dd92ed17fd6f62.webp","item6677":"../game-assets/images/9b4bc038e0e6634fbf0255e0.webp","item6690":"../game-assets/images/09221c4438bceb012788fb30.webp","item6691":"../game-assets/images/31a1241d4ac7f0ee8e63aa7a.webp","item6692":"../game-assets/images/dc8c8bd25c3e0c9428706a5a.webp","item6693":"../game-assets/images/96aff8bf19c0095d687e4865.webp","item6694":"../game-assets/images/688b56f94e341f8cc3aec706.webp","item6695":"../game-assets/images/8e9290da037a788096898995.webp","item6696":"../game-assets/images/e8fff62fede55c96ec3001d7.webp","item6697":"../game-assets/images/48eefb5ff82bbab31cb4bd6c.webp","item6698":"../game-assets/images/9a27b79a49d5a5c43af54815.webp","item6699":"../game-assets/images/1a7c193d087ca9cac73f53a7.webp","item6700":"../game-assets/images/9a89e16f133d5f308617c480.webp","item6701":"../game-assets/images/03f6452a329c815669e9669c.webp","item6702":"../game-assets/images/ffe8b4b6e1c52501cba61c10.webp","item7050":"../game-assets/images/bc45be904276e3182f862152.webp","item8001":"../game-assets/images/1925a933828c555a00c192dd.webp","item8010":"../game-assets/images/851f5644eb678a5da9b1310d.webp","item8020":"../game-assets/images/93c70c98a07685ef80e42d79.webp","item9168":"../game-assets/images/d30f971e63a24e371d8b9eb3.webp","item9171":"../game-assets/images/627093abe5555b58223cacbf.webp","item9172":"../game-assets/images/fa1361c0448f45756d029316.webp","item9173":"../game-assets/images/f7b6184b861498471bc77e36.webp","item9174":"../game-assets/images/e1e43bc2bc64622b85c5172d.webp","item9175":"../game-assets/images/4a9e343b1f106f9b12491e69.webp","item9176":"../game-assets/images/34c1456d588fcf4e44df5fda.webp","item9177":"../game-assets/images/06e9bfe082b99d09ee5501be.webp","item9178":"../game-assets/images/85500d60ef7c0c68ec74eeb6.webp","item9179":"../game-assets/images/683c7cb6343b8dab3423c35a.webp","item9180":"../game-assets/images/a4483f84ce5b8b75f819b137.webp","item9181":"../game-assets/images/6369178031a053701df921e2.webp","item9183":"../game-assets/images/9a2384f86bfe33a1acb13763.webp","item9184":"../game-assets/images/60d681c0227ea30a4223658d.webp","item9185":"../game-assets/images/2fd25c1f7f38ba5b209baeb2.webp","item9187":"../game-assets/images/16c88e9098f5edb21daec7d1.webp","item9188":"../game-assets/images/2c0bb08c76714c9da7f63b6f.webp","item9189":"../game-assets/images/fd7dd55c980500a906a7b6cd.webp","item9190":"../game-assets/images/72a8336208960894b5db804c.webp","item9192":"../game-assets/images/663ade563de76f5930648bd1.webp","item9193":"../game-assets/images/2a632f5e6ef2e8246b86c895.webp","item9271":"../game-assets/images/d611187e33e7a41f23cefa06.webp","item9272":"../game-assets/images/635525660b739d6c240fb75e.webp","item9273":"../game-assets/images/ae0c707a4943cc84c8ad27e8.webp","item9274":"../game-assets/images/bfd080ee2efdc8b608125974.webp","item9275":"../game-assets/images/dcbe6aa1073c81760c843ea3.webp","item9276":"../game-assets/images/3a2502719a239fe9cc51c580.webp","item9277":"../game-assets/images/880b5eec72f055c0ccb5b588.webp","item9278":"../game-assets/images/a67b5c683e79f911d2549e11.webp","item9279":"../game-assets/images/63afe2d9534027bc51cb6b00.webp","item9280":"../game-assets/images/0fda3633e46890de0c6ab9b7.webp","item9281":"../game-assets/images/f0d84c4204907201d303a933.webp","item9283":"../game-assets/images/911f2d5566befa3501b951d9.webp","item9284":"../game-assets/images/5f9f30870070fe621ce611bf.webp","item9285":"../game-assets/images/e357ef60ef10068372eebf20.webp","item9287":"../game-assets/images/a6c49f674412823846218b5b.webp","item9288":"../game-assets/images/6cca95326ea3ac6d720487af.webp","item9289":"../game-assets/images/d004e8c1c10288b7f8134e5f.webp","item9290":"../game-assets/images/c197e15a282c9afc02bd3818.webp","item9292":"../game-assets/images/fdde270516283e9d12649a63.webp","item9293":"../game-assets/images/09f80194102480c8706ec1c2.webp","item9300":"../game-assets/images/0bda645e6e785eeb6e753470.webp","item9301":"../game-assets/images/f17b93ec76a81781b3e692f2.webp","item9302":"../game-assets/images/05d135d4d8a26ef2455c92a8.webp","item9303":"../game-assets/images/6974d78f1f2e4f1612ab8477.webp","item9304":"../game-assets/images/970425fd9c1f26215d19758c.webp","item9305":"../game-assets/images/70506988f714360c2fddcfa8.webp","item9306":"../game-assets/images/94e23a12932de1a02347f3b1.webp","item9307":"../game-assets/images/1dde81a9925732867f9dfda7.webp","item9308":"../game-assets/images/59529214efa5f90e319c96df.webp","item9400":"../game-assets/images/c2c159962fa6f218ef0c6e85.webp","item9401":"../game-assets/images/bc2fd6fde459d7d4a19b427f.webp","item9402":"../game-assets/images/e45e6215438eac88e8962f80.webp","item9403":"../game-assets/images/9a5358fadb052d7f8cde35f7.webp","item9404":"../game-assets/images/1f4eede62ff52296281f0906.webp","item9405":"../game-assets/images/4d7b61681aa576f8e6fc3777.webp","item9406":"../game-assets/images/1a6d4785df5135e3268301f3.webp","item9407":"../game-assets/images/46b5b4e865cc9c79ec570d67.webp","item9408":"../game-assets/images/a4846b8f5620564f668a86ae.webp","item123430":"../game-assets/images/13af31467deb3c28679e52dd.webp","item124011":"../game-assets/images/a2507db7d4ec418fe454f880.webp","item126697":"../game-assets/images/48eefb5ff82bbab31cb4bd6c.webp","item220000":"../game-assets/images/21b2d2e93a91a372480c26d6.webp","item220001":"../game-assets/images/89181f583c236c793d57d124.webp","item220002":"../game-assets/images/cc89b8ee8db604d3a31da773.webp","item220003":"../game-assets/images/a5e6a8bfa242ae334b234947.webp","item220004":"../game-assets/images/9bc89a0bb668ca2de30343bb.webp","item220005":"../game-assets/images/9f88d6f2d294c9d26f9c91fb.webp","item220006":"../game-assets/images/f214b81e2e58afc0b0a3f6b4.webp","item220007":"../game-assets/images/b0aca7fddf65cdd949171292.webp","item220008":"../game-assets/images/96598e37d10675a7614714c3.webp","item220009":"../game-assets/images/96598e37d10675a7614714c3.webp","item220010":"../game-assets/images/96598e37d10675a7614714c3.webp","item220011":"../game-assets/images/96598e37d10675a7614714c3.webp","item220012":"../game-assets/images/4bd539a722ff70f3ebb7a999.webp","item220013":"../game-assets/images/dd176a4c1e172c60910d4ade.webp","item221011":"../game-assets/images/89fed9f94189f5334decd914.webp","item221026":"../game-assets/images/39f0c22f601b1d58e6a1d918.webp","item221031":"../game-assets/images/daccdedbd0b77042e3a4ef1e.webp","item221038":"../game-assets/images/e1ec3bacbce4c4cab7fdfca0.webp","item221043":"../game-assets/images/bc897d2ff880cf248849423a.webp","item221053":"../game-assets/images/1a5af85269ea5b9f26c81c3c.webp","item221057":"../game-assets/images/8111b13b0f4b3331e7233047.webp","item221058":"../game-assets/images/1115303287b7c878c07865ff.webp","item222022":"../game-assets/images/5b0e631f94a33d27fd2fb931.webp","item222051":"../game-assets/images/443ffc0b4c9f136410881a37.webp","item222065":"../game-assets/images/0101aaa83c2b89cac6ff9740.webp","item222141":"../game-assets/images/8348b1a8ffea4adf8684a524.webp","item222502":"../game-assets/images/6122648221cb014a30343faa.webp","item222503":"../game-assets/images/537ad9ea296bf0802ec2e650.webp","item222504":"../game-assets/images/a0db16ce0abd04337def6713.webp","item222510":"../game-assets/images/7c30d1b8cff94215c8424122.webp","item222512":"../game-assets/images/c10cea8035045cb2f79211d0.webp","item222517":"../game-assets/images/1d03508ffe88cbfe3c9d236f.webp","item222522":"../game-assets/images/7d4c9468e19810bb2bb37250.webp","item222523":"../game-assets/images/97d95b6bf139a7d19dba4cac.webp","item222524":"../game-assets/images/5cb0569c3ebb450411bd6bc7.webp","item222525":"../game-assets/images/7a61415acd6373eda23f3869.webp","item222526":"../game-assets/images/78605748d2433e87b90bdd86.webp","item222530":"../game-assets/images/02082093d9998f441c8b7b54.webp","item223001":"../game-assets/images/e8c195e6392e98dded8710a0.webp","item223002":"../game-assets/images/ba0e2dfd0af51553de578256.webp","item223003":"../game-assets/images/689f1cc293151da83efd30ed.webp","item223004":"../game-assets/images/d4f4d397df9ab888e358eb40.webp","item223005":"../game-assets/images/a0ec34f70caede32ebc95472.webp","item223006":"../game-assets/images/fa54f6f7dd702d46148c866c.webp","item223008":"../game-assets/images/13f21f25a579ef5194168097.webp","item223009":"../game-assets/images/44765452fb77dcde9533fb3d.webp","item223011":"../game-assets/images/a1e3160a7f4db89bb57e2a52.webp","item223020":"../game-assets/images/dbdcc3b8a1e7ef87f1739ff8.webp","item223026":"../game-assets/images/bc6a18690fb1e0894b25e15c.webp","item223031":"../game-assets/images/73920f2b451c9917b92f8d95.webp","item223032":"../game-assets/images/2949f45a7f244f5e8b734c0d.webp","item223033":"../game-assets/images/76e20f94084081ae9985ba19.webp","item223036":"../game-assets/images/64e61c36a23353f0f3aafbd8.webp","item223039":"../game-assets/images/d21420a3845cc3a0e824e70a.webp","item223040":"../game-assets/images/3d2c84c7e95d1c7450fb9414.webp","item223042":"../game-assets/images/dc4d83af35d5694e92c26a56.webp","item223046":"../game-assets/images/e2fdac591adcb37ef9a55c07.webp","item223047":"../game-assets/images/890208db6d50c79e19e4ee24.webp","item223050":"../game-assets/images/8906e0d72e43b596be42915a.webp","item223053":"../game-assets/images/42df8a4d615ea0fab0227413.webp","item223057":"../game-assets/images/a4fe2b078f0b3aa55d344f84.webp","item223065":"../game-assets/images/28a42fb124322db7ea840c9f.webp","item223067":"../game-assets/images/7b5eb09c428d16a04a0b7631.webp","item223068":"../game-assets/images/27190a97e4f804b530ad6451.webp","item223069":"../game-assets/images/ed8edbdd66efb4c193483005.webp","item223071":"../game-assets/images/a31e4cf5292f01b912ee5005.webp","item223072":"../game-assets/images/3e48c99cee62e336e18ae583.webp","item223073":"../game-assets/images/10f5bd21804c65dcdc386af1.webp","item223074":"../game-assets/images/0e5a2b6211eff5abee22a0a5.webp","item223075":"../game-assets/images/0ae4461a3060f092df53ba84.webp","item223078":"../game-assets/images/f5a546961e58607fa858fb83.webp","item223084":"../game-assets/images/f26912d8380f4785e7742b0c.webp","item223085":"../game-assets/images/997c2f7bb6ac43ec2140f865.webp","item223087":"../game-assets/images/4bfce57a48f1855ac450c99f.webp","item223089":"../game-assets/images/881db9e3c6c37368e055c6a1.webp","item223091":"../game-assets/images/4de7cb49e261e26cb4f341df.webp","item223094":"../game-assets/images/ce044e83fd6968d0f68300c0.webp","item223095":"../game-assets/images/10642b93807fbae6cb283691.webp","item223100":"../game-assets/images/859019ed4ef7aae74d61e396.webp","item223102":"../game-assets/images/56aa8b06f1dcfde31ddc548e.webp","item223105":"../game-assets/images/878707927b1eac35c47da567.webp","item223107":"../game-assets/images/24cfc73a55b6c963ee0eb9ff.webp","item223109":"../game-assets/images/0f20e99b9c80a85ee8c9c633.webp","item223110":"../game-assets/images/6b71172984774864660b8de4.webp","item223111":"../game-assets/images/9c8f1d435eb67e342987110f.webp","item223112":"../game-assets/images/e25299937a869c26dc3985e7.webp","item223115":"../game-assets/images/2820ecbbef9071e8743580c2.webp","item223116":"../game-assets/images/cae50246c6f9e923a1f45344.webp","item223118":"../game-assets/images/e7439eb5fb5b1897d4467e85.webp","item223119":"../game-assets/images/717001f4702a6dc87a1b40ba.webp","item223121":"../game-assets/images/aff2810b2e96e64c2c88d1a7.webp","item223124":"../game-assets/images/f67e658ce8ea1b3a26a6dec4.webp","item223135":"../game-assets/images/7061c4c9564e3f4ebb0c9f25.webp","item223137":"../game-assets/images/33bf408e3d0569880d9a0ac1.webp","item223139":"../game-assets/images/00f3c34a26f0c547b2bcb1fd.webp","item223142":"../game-assets/images/b9c507ba01e9f52a69e37a54.webp","item223143":"../game-assets/images/f2a8dc5d9abe22e1729b5459.webp","item223146":"../game-assets/images/6b18390b519c44c54bbbb825.webp","item223152":"../game-assets/images/017f5e5786de44790ca55a6c.webp","item223153":"../game-assets/images/d80e1dc4033ca0cba39e18e7.webp","item223156":"../game-assets/images/31edb00860d4c4a7fa3495f3.webp","item223157":"../game-assets/images/2adecf3b3a369afed6073c74.webp","item223158":"../game-assets/images/d09f7dc7f7884c049d086a6f.webp","item223161":"../game-assets/images/be4dce07d381b49ae087cff4.webp","item223165":"../game-assets/images/8f07f19ff38385742a5dfddf.webp","item223172":"../game-assets/images/3cc06c08b0b3e2ea594b0609.webp","item223177":"../game-assets/images/53794ab683387a7edc089851.webp","item223181":"../game-assets/images/7e09bf635557b00d3c7a05e6.webp","item223184":"../game-assets/images/ba92cd56e43e1ed8676a0b1c.webp","item223185":"../game-assets/images/f048aa1883d5d98cf8e4f378.webp","item223190":"../game-assets/images/5f59b19ab2962b6466371bda.webp","item223193":"../game-assets/images/8e583348bea426fce736cd10.webp","item223222":"../game-assets/images/ae483ce188e460eafbb02583.webp","item223302":"../game-assets/images/0853ef3a63cdbe8ceccfa57c.webp","item223504":"../game-assets/images/eb27bb83a5bf3aad16e7619d.webp","item223508":"../game-assets/images/46a0f0622b15099d864dd562.webp","item223742":"../game-assets/images/38fce62f574f51bb428feb7c.webp","item223748":"../game-assets/images/6d858f3ad6ae9946fba29e3b.webp","item223814":"../game-assets/images/3e6e4116bbc6f106db4b6678.webp","item224004":"../game-assets/images/cd196ce525a36d7861ae59c6.webp","item224005":"../game-assets/images/025d475abe0d98014f6b95d3.webp","item224401":"../game-assets/images/0d5620e2a272f152cf351646.webp","item224403":"../game-assets/images/78102489564b934bdaaed11a.webp","item224628":"../game-assets/images/b0955403408df18e195df78e.webp","item224629":"../game-assets/images/8010ea033740035764255220.webp","item224633":"../game-assets/images/628689d08b9900f679d20b27.webp","item224636":"../game-assets/images/f312e3e7e5cb15561adea221.webp","item224637":"../game-assets/images/df559f4a7e55b7fe69f3fc35.webp","item224644":"../game-assets/images/a4630bbf3876ae393635c586.webp","item224645":"../game-assets/images/c9fd2e3dc9e0b25fce986207.webp","item224646":"../game-assets/images/ca1027c1001e7db487a9f741.webp","item226035":"../game-assets/images/032c4e760b730fe541a5d8ec.webp","item226333":"../game-assets/images/7f6debe40937a286de674711.webp","item226609":"../game-assets/images/0842711b5fe8d08218ca12ed.webp","item226610":"../game-assets/images/eaab7e4a80085d605bdf9514.webp","item226616":"../game-assets/images/fbc8b65b8a56faa45723eb84.webp","item226617":"../game-assets/images/8af35b2010bef3f015964388.webp","item226620":"../game-assets/images/96ee30b771e53c248d1e7e38.webp","item226621":"../game-assets/images/f747a1b8db4db90e8d7526aa.webp","item226630":"../game-assets/images/cadccedae456be63117474d1.webp","item226631":"../game-assets/images/4bba0a4417bd6a3cb4e811e1.webp","item226632":"../game-assets/images/d12c3fb94e3831109e2e7749.webp","item226653":"../game-assets/images/df8eed544bc4dd2110b8dd0c.webp","item226655":"../game-assets/images/b8c2d16b81ee9926fcb67cc5.webp","item226656":"../game-assets/images/039bf95843bb0c4ab45371fe.webp","item226657":"../game-assets/images/25e03b015d079310d3887257.webp","item226660":"../game-assets/images/96ffbc50b16b5d70c0381a3f.webp","item226662":"../game-assets/images/3080dae8dd8defaebfd57cd0.webp","item226664":"../game-assets/images/bbe12d52600bc18496d985d5.webp","item226665":"../game-assets/images/0eaf04ff7d9cee06c8d5986b.webp","item226667":"../game-assets/images/28c4b0faa21d82a633d0f8c9.webp","item226668":"../game-assets/images/3a3577a9671e73aaabea00a6.webp","item226671":"../game-assets/images/e97e75de6cd1a97a1b953842.webp","item226672":"../game-assets/images/19e211f49c7409d07148d01f.webp","item226673":"../game-assets/images/e69f40372a1ff49820ba8731.webp","item226675":"../game-assets/images/9c0c17aafec6d2d087c45ecf.webp","item226676":"../game-assets/images/05ab508f05dd92ed17fd6f62.webp","item226691":"../game-assets/images/31a1241d4ac7f0ee8e63aa7a.webp","item226692":"../game-assets/images/dc8c8bd25c3e0c9428706a5a.webp","item226693":"../game-assets/images/96aff8bf19c0095d687e4865.webp","item226694":"../game-assets/images/688b56f94e341f8cc3aec706.webp","item226695":"../game-assets/images/8e9290da037a788096898995.webp","item226696":"../game-assets/images/e8fff62fede55c96ec3001d7.webp","item226697":"../game-assets/images/48eefb5ff82bbab31cb4bd6c.webp","item226698":"../game-assets/images/9a27b79a49d5a5c43af54815.webp","item226699":"../game-assets/images/1a7c193d087ca9cac73f53a7.webp","item226701":"../game-assets/images/03f6452a329c815669e9669c.webp","item228001":"../game-assets/images/1925a933828c555a00c192dd.webp","item228002":"../game-assets/images/447839ac3e664169c0fa6d81.webp","item228003":"../game-assets/images/f21445d21f054dd53b226c3e.webp","item228004":"../game-assets/images/a4146e54c74990bc4d8ea4eb.webp","item228005":"../game-assets/images/3e4e26834e7bacd54386393b.webp","item228006":"../game-assets/images/b6fb9d563a9967fb612571b9.webp","item228008":"../game-assets/images/4dc3101f9bb4198dc5a3bef9.webp","item228009":"../game-assets/images/0e6f342d03720d44b4c42672.webp","item228020":"../game-assets/images/93c70c98a07685ef80e42d79.webp","item322065":"../game-assets/images/0101aaa83c2b89cac6ff9740.webp","item322526":"../game-assets/images/78605748d2433e87b90bdd86.webp","item322530":"../game-assets/images/02082093d9998f441c8b7b54.webp","item323002":"../game-assets/images/ba0e2dfd0af51553de578256.webp","item323003":"../game-assets/images/689f1cc293151da83efd30ed.webp","item323004":"../game-assets/images/d4f4d397df9ab888e358eb40.webp","item323040":"../game-assets/images/3d2c84c7e95d1c7450fb9414.webp","item323042":"../game-assets/images/dc4d83af35d5694e92c26a56.webp","item323050":"../game-assets/images/8906e0d72e43b596be42915a.webp","item323070":"../game-assets/images/4cf83fa3b6d343fe3aefb5a7.webp","item323075":"../game-assets/images/0ae4461a3060f092df53ba84.webp","item323107":"../game-assets/images/24cfc73a55b6c963ee0eb9ff.webp","item323109":"../game-assets/images/0f20e99b9c80a85ee8c9c633.webp","item323110":"../game-assets/images/6b71172984774864660b8de4.webp","item323119":"../game-assets/images/717001f4702a6dc87a1b40ba.webp","item323121":"../game-assets/images/aff2810b2e96e64c2c88d1a7.webp","item323190":"../game-assets/images/5f59b19ab2962b6466371bda.webp","item323222":"../game-assets/images/ae483ce188e460eafbb02583.webp","item323504":"../game-assets/images/eb27bb83a5bf3aad16e7619d.webp","item324005":"../game-assets/images/025d475abe0d98014f6b95d3.webp","item326616":"../game-assets/images/fbc8b65b8a56faa45723eb84.webp","item326617":"../game-assets/images/8af35b2010bef3f015964388.webp","item326620":"../game-assets/images/96ee30b771e53c248d1e7e38.webp","item326621":"../game-assets/images/f747a1b8db4db90e8d7526aa.webp","item326657":"../game-assets/images/25e03b015d079310d3887257.webp","item328020":"../game-assets/images/93c70c98a07685ef80e42d79.webp","item443054":"../game-assets/images/b8178eff1b281c4a56a6d04d.webp","item443055":"../game-assets/images/73f37ef1280a1439efe35fda.webp","item443056":"../game-assets/images/f00147fedd33ce5ef0f8e955.webp","item443058":"../game-assets/images/2702d85ab3156d42fe8354d0.webp","item443059":"../game-assets/images/8b70a787c807957aa6b5d7d6.webp","item443060":"../game-assets/images/c7debb37b070b61c3ab29b90.webp","item443061":"../game-assets/images/7d7d0a37fb3ebc8403656770.webp","item443062":"../game-assets/images/e802e55fddafc7c7f3ebb2ff.webp","item443063":"../game-assets/images/70b3e92c7e38b3e2154d7f8b.webp","item443064":"../game-assets/images/e04e49e3c363f6def058aa3d.webp","item443069":"../game-assets/images/68d77bce4375dead09210345.webp","item443079":"../game-assets/images/dccab4e4bbf9ceea129e8c57.webp","item443080":"../game-assets/images/318c6efb2b964bb7e2b60d05.webp","item443081":"../game-assets/images/45d34f5ac8c44888e2005098.webp","item443083":"../game-assets/images/c210ba596416c0d42c38522e.webp","item443090":"../game-assets/images/779bd157c6c296551f5b2e42.webp","item443193":"../game-assets/images/8e583348bea426fce736cd10.webp","item444636":"../game-assets/images/f312e3e7e5cb15561adea221.webp","item444637":"../game-assets/images/df559f4a7e55b7fe69f3fc35.webp","item444644":"../game-assets/images/a4630bbf3876ae393635c586.webp","item446632":"../game-assets/images/d12c3fb94e3831109e2e7749.webp","item446656":"../game-assets/images/039bf95843bb0c4ab45371fe.webp","item446667":"../game-assets/images/28c4b0faa21d82a633d0f8c9.webp","item446671":"../game-assets/images/e97e75de6cd1a97a1b953842.webp","item446691":"../game-assets/images/31a1241d4ac7f0ee8e63aa7a.webp","item446693":"../game-assets/images/96aff8bf19c0095d687e4865.webp","item447100":"../game-assets/images/29bb319fc6b50c7ad393db28.webp","item447101":"../game-assets/images/41cb1c16c28e9c6e3c59b05a.webp","item447102":"../game-assets/images/6e7548492bf398ff7367aa51.webp","item447103":"../game-assets/images/9f030a650d397f8c00c4b68e.webp","item447104":"../game-assets/images/787dde2f026d2c48aa0b5c58.webp","item447105":"../game-assets/images/e305223099662acc5b671760.webp","item447106":"../game-assets/images/fc0ef12c18f130476df8d2c6.webp","item447107":"../game-assets/images/bdb397c28d1f60b8d0ac1519.webp","item447108":"../game-assets/images/b93b104e3396c1a49ac20cb8.webp","item447109":"../game-assets/images/032c4e760b730fe541a5d8ec.webp","item447110":"../game-assets/images/53110d78567a97da30a07d20.webp","item447111":"../game-assets/images/11fb72065d12fad7096252e5.webp","item447112":"../game-assets/images/5fa76e1556efc26075aee927.webp","item447113":"../game-assets/images/abe4be8c46001cd1d72be4bb.webp","item447114":"../game-assets/images/2a2a7b858ddab1887319bd1f.webp","item447115":"../game-assets/images/a3bd160f1d306b4270b37d1a.webp","item447116":"../game-assets/images/76891c80cec551c9618b258b.webp","item447118":"../game-assets/images/6b8f1a02589c2c497dd1b6a9.webp","item447119":"../game-assets/images/060531991c4bcffe3f861319.webp","item447120":"../game-assets/images/346b7c8e2919d5f2e3cccf08.webp","item447121":"../game-assets/images/0509a6697ed19ad9be3d0600.webp","item447122":"../game-assets/images/6e8931beca00cb8aba60fe09.webp","item447123":"../game-assets/images/c1c6b54f3699ea740181450f.webp","item663039":"../game-assets/images/d21420a3845cc3a0e824e70a.webp","item663056":"../game-assets/images/f00147fedd33ce5ef0f8e955.webp","item663058":"../game-assets/images/2702d85ab3156d42fe8354d0.webp","item663059":"../game-assets/images/8b70a787c807957aa6b5d7d6.webp","item663060":"../game-assets/images/c7debb37b070b61c3ab29b90.webp","item663064":"../game-assets/images/e04e49e3c363f6def058aa3d.webp","item663146":"../game-assets/images/6b18390b519c44c54bbbb825.webp","item663172":"../game-assets/images/3cc06c08b0b3e2ea594b0609.webp","item663193":"../game-assets/images/8e583348bea426fce736cd10.webp","item664011":"../game-assets/images/a2507db7d4ec418fe454f880.webp","item664403":"../game-assets/images/78102489564b934bdaaed11a.webp","item664644":"../game-assets/images/a4630bbf3876ae393635c586.webp","item667101":"../game-assets/images/41cb1c16c28e9c6e3c59b05a.webp","item667109":"../game-assets/images/032c4e760b730fe541a5d8ec.webp","item667112":"../game-assets/images/5fa76e1556efc26075aee927.webp","item667666":"../game-assets/images/05ab508f05dd92ed17fd6f62.webp","item771001":"../game-assets/images/35677782be4e1a82de315356.webp","item771004":"../game-assets/images/e5874598ea390a3f51f67d38.webp","item771006":"../game-assets/images/00b355afff3047d63d639278.webp","item771011":"../game-assets/images/b2c10689b35534cc8f132658.webp","item771018":"../game-assets/images/c2f0ad2e68a1e40bcf479787.webp","item771026":"../game-assets/images/db15cce9d2071369b88ef8a5.webp","item771027":"../game-assets/images/68eca09347fb44dbe247a5cb.webp","item771028":"../game-assets/images/8bf13c174205fed8e7594410.webp","item771029":"../game-assets/images/c6235580a7e613e9b2d36e8c.webp","item771031":"../game-assets/images/c2460df711c8bf76e687a312.webp","item771033":"../game-assets/images/83df8bff0cb9ed4e4cddafce.webp","item771036":"../game-assets/images/7e40f7cbfcb1f11c1a0925fc.webp","item771037":"../game-assets/images/6992a111f295131e550fde25.webp","item771038":"../game-assets/images/8d38703f3ae76504fae711f5.webp","item771039":"../game-assets/images/0e847077eec0366ca08e1043.webp","item771042":"../game-assets/images/fe34ccb0b435e4e084b05915.webp","item771043":"../game-assets/images/b925a82f9036b9b05932d4de.webp","item771051":"../game-assets/images/9697aa5f33c528f2e0aaa931.webp","item771052":"../game-assets/images/fa4a55690ae363ca0f163e2f.webp","item771053":"../game-assets/images/8e0eba5f135b6985954bc3fb.webp","item771054":"../game-assets/images/042128c3614e1de919eeb901.webp","item771055":"../game-assets/images/adaa33d287c54b725010d57d.webp","item771056":"../game-assets/images/803d6c0f4c6933011c359f0f.webp","item771057":"../game-assets/images/c3a6b346f8aab91741abc054.webp","item771058":"../game-assets/images/1d6895af44a21a5436b44844.webp","item771080":"../game-assets/images/1c1fe93c7b55755675ad01d4.webp","item771500":"../game-assets/images/6b6495fbaafb2265069fec62.webp","item772001":"../game-assets/images/d3416ac9602032101f3427f5.webp","item772003":"../game-assets/images/1d87d6594273846777489663.webp","item772004":"../game-assets/images/5425f71d64e2f3664b97e397.webp","item772009":"../game-assets/images/ab38359cc38d2b2dd72bc509.webp","item772037":"../game-assets/images/bde803a1cc0e21df9bb85ee9.webp","item772038":"../game-assets/images/0cf9da7e909557199c0698ee.webp","item772039":"../game-assets/images/378e113c05e5d3ee5411e572.webp","item772041":"../game-assets/images/3154c3727355ebbe74e5407f.webp","item772042":"../game-assets/images/02b56556edc34e59282db530.webp","item772043":"../game-assets/images/a95b73e013411c3a1448b4f3.webp","item772044":"../game-assets/images/165cdefbb89df1fdadd9055e.webp","item772045":"../game-assets/images/242954bc3982b2921e88e659.webp","item772049":"../game-assets/images/f67b61aafc001c2c6ee0c0f1.webp","item772050":"../game-assets/images/f7899cf55ccf5ed3dc354d5e.webp","item772139":"../game-assets/images/35be1cdb293b448ba186a3e1.webp","item772140":"../game-assets/images/788f3a97e64c6b17c0d8c8a3.webp","item773001":"../game-assets/images/a78c0aa40d083828322b4acb.webp","item773003":"../game-assets/images/176335a432f22ca8f43089e8.webp","item773004":"../game-assets/images/cdc787c16e98791f352f983c.webp","item773005":"../game-assets/images/b9cd37ec789187a69ddc4ccf.webp","item773006":"../game-assets/images/fb2d961608bb66f40670d41f.webp","item773009":"../game-assets/images/700978163791ef7eb4a86b63.webp","item773010":"../game-assets/images/c3c79e13b92af96251620dc4.webp","item773020":"../game-assets/images/758f849c1ca5c71584d32bbc.webp","item773022":"../game-assets/images/3220d69ce9fbd483577728b7.webp","item773023":"../game-assets/images/886b92102bcfe8aa8e9c0f2c.webp","item773024":"../game-assets/images/44c0c991a1033ace46e71d13.webp","item773025":"../game-assets/images/9fe22a79374b32598c99eafa.webp","item773026":"../game-assets/images/0b96121d97b29d996c0431fb.webp","item773027":"../game-assets/images/9b68e03c74d983e36549e40e.webp","item773028":"../game-assets/images/5af6e12e542dce3296bb8de1.webp","item773031":"../game-assets/images/f31781b9c5ddacff659cf512.webp","item773035":"../game-assets/images/c44963c815eae664baa068a2.webp","item773037":"../game-assets/images/68dadc568b8638a5ec8fded6.webp","item773040":"../game-assets/images/6241ceaf32c63c7a811f0676.webp","item773041":"../game-assets/images/6fa72d292b733a5ab7da4ac2.webp","item773042":"../game-assets/images/b4c295f2667b805be7be83fb.webp","item773044":"../game-assets/images/f74990396dc2774ad1ad8f27.webp","item773046":"../game-assets/images/08e9a2566e3471af89b66cf5.webp","item773047":"../game-assets/images/dacbb9709ec4cc4727d6dbcd.webp","item773050":"../game-assets/images/87648bcffa113611f782e4a6.webp","item773052":"../game-assets/images/8ed3ce42898c1567bc988298.webp","item773056":"../game-assets/images/54d54f18804116bbc299f977.webp","item773057":"../game-assets/images/06440a53593c123ff169673c.webp","item773060":"../game-assets/images/0d31875413cfda1c05cfaba6.webp","item773063":"../game-assets/images/153ac1f819af83161262af22.webp","item773064":"../game-assets/images/4c92bee682c9acafb3b2d2d7.webp","item773065":"../game-assets/images/22f4c78f5b062bc1f5705ba8.webp","item773067":"../game-assets/images/570e083f8ed92579c5a1daa8.webp","item773068":"../game-assets/images/b40bc0eab57412ed169797e4.webp","item773069":"../game-assets/images/9bfd10d8a66ea2e1a3df6b1d.webp","item773070":"../game-assets/images/1f0327133ef8014370c0214b.webp","item773071":"../game-assets/images/5a19bfc5970ec4a4c86fe428.webp","item773072":"../game-assets/images/48d9b44eb8b26520926eeeaa.webp","item773073":"../game-assets/images/74e80e1e251dbebb524ef213.webp","item773074":"../game-assets/images/2ca2b27c35937df705a8eab7.webp","item773075":"../game-assets/images/8b01026247c0e266c1ad53ac.webp","item773077":"../game-assets/images/ed9e1c33b591dfbf150972ce.webp","item773078":"../game-assets/images/2c03255a05235e82db3267b8.webp","item773082":"../game-assets/images/14a3f1765a62eae32a2732bc.webp","item773083":"../game-assets/images/cbe5d95ef4a1d4856b6eae44.webp","item773084":"../game-assets/images/787dde2f026d2c48aa0b5c58.webp","item773085":"../game-assets/images/92c9430c62eb723ce9629b20.webp","item773086":"../game-assets/images/18025411fda739250d6e5a83.webp","item773087":"../game-assets/images/423a86c58bbb7d2757fe4508.webp","item773089":"../game-assets/images/70789c07b05ace65b6db2f4e.webp","item773091":"../game-assets/images/44b1f4c7b6d221b5c458d4ff.webp","item773092":"../game-assets/images/5cd6f964bf2065b80a65739e.webp","item773093":"../game-assets/images/99aa280d46adcbe8b7a994e1.webp","item773096":"../game-assets/images/470894a630c7ca5d7e0b39d1.webp","item773098":"../game-assets/images/14d7da8f6f31ebb01f4b7e07.webp","item773100":"../game-assets/images/c1e443f5e7f995a2c9a1cc9a.webp","item773101":"../game-assets/images/8c6b77a89040a3c6055c92cc.webp","item773102":"../game-assets/images/e9d0d1909575cdea40a7e0a2.webp","item773105":"../game-assets/images/9b9fd6caae6f0768ee9e218c.webp","item773106":"../game-assets/images/f7bb867daf19e055a217737e.webp","item773107":"../game-assets/images/6f507fb4207d988e38d0c2d2.webp","item773108":"../game-assets/images/a8bb547d6ceb1ece83fd1f90.webp","item773109":"../game-assets/images/2a82893f019bbff907130609.webp","item773110":"../game-assets/images/41dac45ff3a70bdf082e5574.webp","item773111":"../game-assets/images/692a00397239e7ebdb0dfd15.webp","item773114":"../game-assets/images/eb8dce759c7690f3e60084c3.webp","item773115":"../game-assets/images/726387670cdfdf408209bffb.webp","item773116":"../game-assets/images/c039eace203e41c7a0801cac.webp","item773117":"../game-assets/images/0032e012af436d8853309b0b.webp","item773123":"../game-assets/images/8498f19b4e303f593c6a2d46.webp","item773124":"../game-assets/images/0da923c102bf28f32d5de3aa.webp","item773128":"../game-assets/images/47bc54135f4e26cb7c5bf853.webp","item773131":"../game-assets/images/14005c30b5a8d16ad6b52bac.webp","item773132":"../game-assets/images/6e9b7d84356915bad54ad0e2.webp","item773134":"../game-assets/images/0d91b390e62c87618c958602.webp","item773135":"../game-assets/images/40648c727c731b58bec90874.webp","item773136":"../game-assets/images/2ac1eb408c821038832c630f.webp","item773138":"../game-assets/images/0646128bd3bb57a735e39aa4.webp","item773139":"../game-assets/images/9e94221b15c373ecb1cd0207.webp","item773140":"../game-assets/images/22a594835bf2d7bcd102df32.webp","item773141":"../game-assets/images/06877b04e37e624ee7429a53.webp","item773142":"../game-assets/images/646b1ed23675fb09d0c6e9c4.webp","item773143":"../game-assets/images/a15c1d19914fa70cc24f5ca3.webp","item773144":"../game-assets/images/2b7bbf2636c071642d8815b7.webp","item773145":"../game-assets/images/bb5fc0abb66f417c172cd99d.webp","item773146":"../game-assets/images/c6be299d4fd8fb3002c9f847.webp","item773151":"../game-assets/images/d826036ffee3e25110dd9a43.webp","item773152":"../game-assets/images/c0261c5510a5b01fb44f5961.webp","item773153":"../game-assets/images/6449df4c02eeae136ccdc273.webp","item773154":"../game-assets/images/f72dca045b322c3b557413fc.webp","item773155":"../game-assets/images/6aea8e404db00e9fa24aa867.webp","item773156":"../game-assets/images/86622bad7af0b702683b92f8.webp","item773157":"../game-assets/images/52dd7c29b4ea70342b51d8d0.webp","item773158":"../game-assets/images/a0ea7f97d4088f638efd0939.webp","item773160":"../game-assets/images/c63b2a5573ce5ad4f38a659c.webp","item773161":"../game-assets/images/99dee72a0493650edd39a8ef.webp","item773162":"../game-assets/images/1b80c087e1333663547d88e4.webp","item773165":"../game-assets/images/a2f466de94d557027749bbf3.webp","item773172":"../game-assets/images/3b3b91764ceba948192232f0.webp","item773173":"../game-assets/images/2f22276cabec8f61b6fcb449.webp","item773174":"../game-assets/images/74efd13b24e7ee050120d874.webp","item773178":"../game-assets/images/c74ccfd5d7ea90b788b539d6.webp","item773190":"../game-assets/images/190d35520ee98966e8f2a8d1.webp","item773191":"../game-assets/images/8e6aa782214855a8643e0cf1.webp","item773206":"../game-assets/images/211595e666d64e3a1dcaaba0.webp","item773207":"../game-assets/images/0aac4b20baee21cb68096523.webp","item773209":"../game-assets/images/87ceb34e23429f3ce6b2c38f.webp","item773211":"../game-assets/images/0c8634c0532aa6ab8043b6e3.webp","item773222":"../game-assets/images/b7fb4b02c2930ebd908ac28d.webp","item773340":"../game-assets/images/6fd0b44bfd55054de146c519.webp","item773348":"../game-assets/images/8cf5a57a7eb07993e0fc9470.webp","item773504":"../game-assets/images/eb27bb83a5bf3aad16e7619d.webp","item773512":"../game-assets/images/dd634abd7cdfb0d6c0087178.webp","item773513":"../game-assets/images/6a22feb36fd749d24bd341e0.webp","item773514":"../game-assets/images/6a22feb36fd749d24bd341e0.webp","item773515":"../game-assets/images/6a22feb36fd749d24bd341e0.webp","item773516":"../game-assets/images/6a22feb36fd749d24bd341e0.webp","item773517":"../game-assets/images/627ec9077440ef382b203ed8.webp","item773518":"../game-assets/images/b452dc3950d4058a43beb931.webp","item773519":"../game-assets/images/24918b7412be0530f7f83c90.webp","item773521":"../game-assets/images/1d87d6594273846777489663.webp","item994403":"../game-assets/images/78102489564b934bdaaed11a.webp","1":"../game-assets/images/f7780f72440a76d54502897b.webp","2":"../game-assets/images/bf2ef608813406e9950799e5.webp","3":"../game-assets/images/adebfa22b8b974e92c08bd06.webp","4":"../game-assets/images/c32ffbb95fe09706b65c9521.webp","5":"../game-assets/images/ab482b8896ca5b470b5ad758.webp","6":"../game-assets/images/c4f93f81938e155dbc380cd1.webp","7":"../game-assets/images/19f959a8fb909adae8583dbc.webp","8":"../game-assets/images/a86bcde9ef83b50c1433b5d7.webp","9":"../game-assets/images/9ff191074521da34a0b8af4b.webp","10":"../game-assets/images/77b9d19c520c1704327e2d39.webp","11":"../game-assets/images/adebfa22b8b974e92c08bd06.webp","12":"../game-assets/images/587b3ff53390ca3bf06947d1.webp","13":"../game-assets/images/9c6eb01b24dfc9882385ab45.webp","14":"../game-assets/images/63e5004ebd357e08d5ff1e6f.webp","15":"../game-assets/images/6d4d7ea3c8c985bc1211b044.webp","16":"../game-assets/images/6469f39580b97d49a0cc19d4.webp","17":"../game-assets/images/bcc865ce78daf7e8a7877a52.webp","18":"../game-assets/images/c784d52ba47fe2cf4a056de4.webp","19":"../game-assets/images/a08f9d4b36f903a5bb8dd71a.webp","20":"../game-assets/images/cb42db2c14904c8ab504c700.webp","21":"../game-assets/images/0e7500c15f5e5be9098c9378.webp","22":"../game-assets/images/9dfb020ab0502f255758eeb1.webp","23":"../game-assets/images/ab5e33d5c3d012566521a605.webp","24":"../game-assets/images/756f323bdcab66d39497ff36.webp","25":"../game-assets/images/24f3fce8790f688b01032fb4.webp","26":"../game-assets/images/6a157862f9df746ea9aa54ff.webp","27":"../game-assets/images/d3a91110660e434ca92a4849.webp","28":"../game-assets/images/5c19c446f6aaaa49546a0c51.webp","29":"../game-assets/images/4957da939238fea84a1c56da.webp","30":"../game-assets/images/888b32991dc96be669b83689.webp","31":"../game-assets/images/01512aad1d36a5be61dc86a8.webp","32":"../game-assets/images/f988499232e87fe505c07197.webp","33":"../game-assets/images/46946b73b3683b42797d4521.webp","34":"../game-assets/images/405c1ee5c38d8e823d8208b9.webp","35":"../game-assets/images/e95ed214fd30eb44c024b1c9.webp","36":"../game-assets/images/82d14e0bd4e16016b18199b7.webp","37":"../game-assets/images/58950efc86af1a80c17f1ce9.webp","38":"../game-assets/images/7070a83638bffccbc439704b.webp","39":"../game-assets/images/ba3f4765c0f0cab5a64010ff.webp","40":"../game-assets/images/a7f9a1371c41159e96121e96.webp","41":"../game-assets/images/c65f3d6d3ab1e09d94e895ce.webp","42":"../game-assets/images/aa131608ffc943096139320f.webp","43":"../game-assets/images/681466fc3daaa45cb6fb9bf8.webp","44":"../game-assets/images/46bd2beca6099c3941aec25e.webp","45":"../game-assets/images/a28a69e2548025ef89388630.webp","46":"../game-assets/images/edae2c2f56e2625d77533913.webp","47":"../game-assets/images/1db75e2f0bb8593d0d86fe25.webp","48":"../game-assets/images/dc35766dadd376796e546160.webp","49":"../game-assets/images/233d0d086bba92ed040e7942.webp","50":"../game-assets/images/1b34ff8e62ee0586903f7ed8.webp","51":"../game-assets/images/b3d0035a58c6e4e31f663423.webp","52":"../game-assets/images/e010c1c56abeb08bfcf236dd.webp","53":"../game-assets/images/d874c17191be78c2b08f6961.webp","54":"../game-assets/images/b28503577880eff169d23750.webp","55":"../game-assets/images/9a67bfd05935f5769454eeea.webp","56":"../game-assets/images/6f08ec0ebb8ca596e56c1051.webp","57":"../game-assets/images/6f08ec0ebb8ca596e56c1051.webp","58":"../game-assets/images/dfe19f4dfabc61997606fa1c.webp","59":"../game-assets/images/b623d11f6ae91fc08171b24f.webp","60":"../game-assets/images/72bbb5a9287cc8533936703c.webp","61":"../game-assets/images/c5bf18dcd4958d4f4bfb831f.webp","62":"../game-assets/images/184548c91ff10b67e7430fa5.webp","63":"../game-assets/images/022864879a6347d22019415f.webp","64":"../game-assets/images/cb42db2c14904c8ab504c700.webp","65":"../game-assets/images/28ae99b00a99cb5fcb82fe7d.webp","66":"../game-assets/images/9a11221a572d4483d90804bd.webp","67":"../game-assets/images/2bc0342d050926226dea343d.webp","68":"../game-assets/images/bfc96d0d213724c9a9e024fc.webp","69":"../game-assets/images/552c4eb7d077c02ce9e4e30c.webp","70":"../game-assets/images/14a00495d8828bd63de6affc.webp","71":"../game-assets/images/321ae8905edb2dfe2a5b75b1.webp","72":"../game-assets/images/1f74275f8a89cccf15ed7ede.webp","73":"../game-assets/images/0d970b3d74b1e4639032f7ec.webp","74":"../game-assets/images/e1d5f4167bd1665db7855ef4.webp","75":"../game-assets/images/49c79baf68ad8d7dc7e81af0.webp","76":"../game-assets/images/d10848cd7969141e8ed3bc16.webp","77":"../game-assets/images/50619ec68e07109b07f38eb9.webp","78":"../game-assets/images/af84eab94bccfa5299202e4d.webp","79":"../game-assets/images/6b83ce3d14263329886c2821.webp","80":"../game-assets/images/ce45dd89e5b71254e9c98044.webp","81":"../game-assets/images/3db2f2d54aee4397f90bfe91.webp","82":"../game-assets/images/9dfb020ab0502f255758eeb1.webp","83":"../game-assets/images/9810fee72e3d6a5ac2b3942d.webp","84":"../game-assets/images/e010c1c56abeb08bfcf236dd.webp","85":"../game-assets/images/91bc0a3114f0384e60d00034.webp","86":"../game-assets/images/3239bc56547c803011d6aa2d.webp","87":"../game-assets/images/28cacf5909101661c74ebeaa.webp","88":"../game-assets/images/0a4234243bbb28823fe9aea9.webp","89":"../game-assets/images/c611aec222880496f5e4f7d5.webp","90":"../game-assets/images/bd6552dbf627060f5901b717.webp","91":"../game-assets/images/1a273deaf08f536560d6fe1c.webp","92":"../game-assets/images/64c4222775ccb7e6a5949277.webp","93":"../game-assets/images/142aef6a99710de9e061034d.webp","94":"../game-assets/images/47c76a4eca9c3386f3cc5a1d.webp","95":"../game-assets/images/c408cd442ea8a22d258351ff.webp","96":"../game-assets/images/d160c6cfbbf2a0a615dd7e49.webp","97":"../game-assets/images/bf71cb991aa44d8cb62cabe4.webp","98":"../game-assets/images/448f65174766d8eb2ae5e77e.webp","99":"../game-assets/images/62a58ae7fca35fcb1dd102e8.webp","102":"../game-assets/images/8ed75da4f82348cf62e48c3c.webp","103":"../game-assets/images/bfc96d0d213724c9a9e024fc.webp","104":"../game-assets/images/7ef08a5b66bf255bf527c846.webp","105":"../game-assets/images/f09efa59bd2c7c3724517656.webp","107":"../game-assets/images/b9b83e42bde11680771f9d49.webp","108":"../game-assets/images/8a31427ab3b3a2d0aa57b0ae.webp","109":"../game-assets/images/25297aeed7172804a162d037.webp","110":"../game-assets/images/accc81e99dd33f139b35df3a.webp","112":"../game-assets/images/251d7654016f1e7dda720587.webp","113":"../game-assets/images/b14463825ca2260c740b4bf8.webp","115":"../game-assets/images/399fdd068bc817b82cae5754.webp","116":"../game-assets/images/f23be9b5d3ebacdbb8bedc4e.webp","118":"../game-assets/images/f73c0a48cfdf759a18fad55a.webp","120":"../game-assets/images/de048c505a2d1323db2953b7.webp","123":"../game-assets/images/17f30731133d7bb4eb41811e.webp","125":"../game-assets/images/1c249d59df2a962ddeebdec7.webp","129":"../game-assets/images/e0be5b4bce62e64f583dd499.webp","133":"../game-assets/images/1b34ff8e62ee0586903f7ed8.webp","134":"../game-assets/images/55c3f3a51bba1ee0fe840ccd.webp","135":"../game-assets/images/10d57f4ecc3dee2fa146f2c0.webp","136":"../game-assets/images/ae0e9caaeb70245346e8bf9f.webp","138":"../game-assets/images/88514116bd2235f2875aa66d.webp","141":"../game-assets/images/77e90a50aed901772babed55.webp","149":"../game-assets/images/8fa8cbb99816c1817979bcd6.webp","150":"../game-assets/images/bfc96d0d213724c9a9e024fc.webp","151":"../game-assets/images/bfc96d0d213724c9a9e024fc.webp","152":"../game-assets/images/2ba60670ce2a759e602bc482.webp","154":"../game-assets/images/832f54ef2b6d98065cdeae94.webp","156":"../game-assets/images/8fcb583445a3cb7eb8995c0d.webp","165":"../game-assets/images/aca78f0d89440009f5c70756.webp","166":"../game-assets/images/6dfb0e8bffad821e04f053f1.webp","170":"../game-assets/images/c0c24b372c4a0852e6e5db44.webp","171":"../game-assets/images/2d7adbdbfbc3f4a3fbda2a40.webp","172":"../game-assets/images/44e8e901134dfe74c988d9e4.webp","174":"../game-assets/images/9a091af255b77b8ad375c555.webp","175":"../game-assets/images/4847a142b7466c1ceea89a3f.webp","176":"../game-assets/images/77b9d19c520c1704327e2d39.webp","177":"../game-assets/images/d92bf1fbd7bface6be796fa1.webp","180":"../game-assets/images/9b2a10ebb81bf12dc47bf40d.webp","181":"../game-assets/images/b3d0035a58c6e4e31f663423.webp","187":"../game-assets/images/8ed75da4f82348cf62e48c3c.webp","192":"../game-assets/images/2f1dc6159fbeb8aab4deb827.webp","193":"../game-assets/images/9a091af255b77b8ad375c555.webp","194":"../game-assets/images/e52149e0904a4dc31fc85005.webp","195":"../game-assets/images/efb8dca6cd568169bce9985f.webp","198":"../game-assets/images/ba91ea39989fd6c32c7bea43.webp","200":"../game-assets/images/b183be28cab2a1edddfd5cd2.webp","204":"../game-assets/images/6179f8cd4bed7b0a280eda26.webp","205":"../game-assets/images/208b6661bd19172325800c21.webp","206":"../game-assets/images/208b6661bd19172325800c21.webp","207":"../game-assets/images/3f140a8ffa793c9b320eb886.webp","208":"../game-assets/images/9a091af255b77b8ad375c555.webp","211":"../game-assets/images/5ae6fe344612ba28e90317dc.webp","213":"../game-assets/images/c7c543fee7e2968cca6d2c45.webp","214":"../game-assets/images/9dfb020ab0502f255758eeb1.webp","215":"../game-assets/images/fed4b4c507764198c00fbad5.webp","216":"../game-assets/images/3e4e116187f076ab600249aa.webp","217":"../game-assets/images/9df4b972023621a298d16028.webp","218":"../game-assets/images/9ce185c9f8a6dae1568d9941.webp","219":"../game-assets/images/51795ae16ca1116d8982a31e.webp","220":"../game-assets/images/c508ad1e87459a79c684b947.webp","221":"../game-assets/images/f3959dda859be593da6f33e3.webp","222":"../game-assets/images/d135740cc194fc4d426aa9b6.webp","223":"../game-assets/images/dc4099e7c92b07e5170c72da.webp","224":"../game-assets/images/4fcbc5228c451df69fa8fe33.webp","225":"../game-assets/images/9630e7746e09ad4f2b59daa0.webp","226":"../game-assets/images/8fd0699eb95943f71c55c391.webp","227":"../game-assets/images/33dbab56b03d26b15db40221.webp","228":"../game-assets/images/17f30731133d7bb4eb41811e.webp","229":"../game-assets/images/b7540f926445ac6b6a2beebb.webp","230":"../game-assets/images/ef56a49133a772c72721699c.webp","231":"../game-assets/images/63d826562b94a4c49fcc3bee.webp","232":"../game-assets/images/3e282dbb7f955fb3af3f1eab.webp","233":"../game-assets/images/0a4234243bbb28823fe9aea9.webp","234":"../game-assets/images/9810fee72e3d6a5ac2b3942d.webp","236":"../game-assets/images/f5b87d7f40ea709bff17d767.webp","237":"../game-assets/images/a5213a93b7219a88c33e39c2.webp","238":"../game-assets/images/15d889c85071f14f1a539b94.webp","239":"../game-assets/images/8d1f6bdfd86977cbd166ca8c.webp","240":"../game-assets/images/f35093a9bab2cca7daa37a95.webp","241":"../game-assets/images/05f1bbbee6e2e00b790a23a8.webp","242":"../game-assets/images/2e9e9c1847b85a8aef133d18.webp","243":"../game-assets/images/6b938defa8b6c1da6e3f056e.webp","250":"../game-assets/images/50ed95cf762d946166e1df4f.webp","251":"../game-assets/images/6f08ec0ebb8ca596e56c1051.webp","301":"../game-assets/images/f6d2a33c726004a5c0e6205f.webp","302":"../game-assets/images/1208c58fad4fca45a4872de5.webp","303":"../game-assets/images/2fc788783dd832ba83435deb.webp","304":"../game-assets/images/9c9e3319f8e07c28545cd3d3.webp","305":"../game-assets/images/4f2c0f533093fe18a7af5220.webp","306":"../game-assets/images/6a157862f9df746ea9aa54ff.webp","307":"../game-assets/images/6469f39580b97d49a0cc19d4.webp","308":"../game-assets/images/3b4a4c5cfd3566c1fecb0ac1.webp","309":"../game-assets/images/c5bf18dcd4958d4f4bfb831f.webp","310":"../game-assets/images/89c00b38f817f7adbdfb138a.webp","311":"../game-assets/images/53f72ca207bae1601606035f.webp","312":"../game-assets/images/e12d64e316f70f2c7ba91b1a.webp","313":"../game-assets/images/51be57c70afb3032166181a8.webp","314":"../game-assets/images/75d514ebdcdc295f4f275e8f.webp","315":"../game-assets/images/4957da939238fea84a1c56da.webp","316":"../game-assets/images/bd9dbef96e89f8be20ceb4c9.webp","317":"../game-assets/images/c6cc1875c4c5b7a45244ebae.webp","318":"../game-assets/images/7887b5a9c79070bb7f5d1439.webp","319":"../game-assets/images/6634f5d1ff7cb85685063c1b.webp","320":"../game-assets/images/96f5af111c9310dd98a0e444.webp","321":"../game-assets/images/741ce178062df8b2509e7636.webp","322":"../game-assets/images/dc306e2755b91198e9a88254.webp","323":"../game-assets/images/c786ec12c97801890a4c63e3.webp","324":"../game-assets/images/e6be09b6b4f4295ada74a013.webp","326":"../game-assets/images/67ce9b59ac73d84a720795c1.webp","327":"../game-assets/images/cb42db2c14904c8ab504c700.webp","328":"../game-assets/images/9a11221a572d4483d90804bd.webp","329":"../game-assets/images/c408cd442ea8a22d258351ff.webp","330":"../game-assets/images/9ce185c9f8a6dae1568d9941.webp","331":"../game-assets/images/d95c3b83463d5a6b57e3f65e.webp","332":"../game-assets/images/9a091af255b77b8ad375c555.webp","333":"../game-assets/images/7f18f1c19ca79c4af9dfc45c.webp","334":"../game-assets/images/ef56a49133a772c72721699c.webp","335":"../game-assets/images/e3fae6c151f676a666ad81c3.webp","336":"../game-assets/images/a5c9a401447584830090ed8c.webp","338":"../game-assets/images/13d32dbe811878c69cbf49d5.webp","340":"../game-assets/images/77cc5cdb9c5ccab66c35575b.webp","341":"../game-assets/images/c55e58f4c86009efb6776817.webp","342":"../game-assets/images/47336836e7231da86dc4916f.webp","343":"../game-assets/images/10b146674eccae4d4cf0daa6.webp","344":"../game-assets/images/bcd5b1e04267991371ac9263.webp","345":"../game-assets/images/a680dc16e14f3b0306d4671d.webp","346":"../game-assets/images/ed10044d47d372630f2da18f.webp","347":"../game-assets/images/e55c9a5c1f21620ad996c4a7.webp","348":"../game-assets/images/3679d735ff713e0bf070a5ce.webp","349":"../game-assets/images/1a0719535f10120305160209.webp","350":"../game-assets/images/28edb5300b2d2dd69e5de0df.webp","351":"../game-assets/images/1797f203888fb8338f5084e5.webp","354":"../game-assets/images/b3e732d5695cecee5d4f50ca.webp","355":"../game-assets/images/9a8af0a03f1d6d15f096e0e5.webp","356":"../game-assets/images/1ff7de01b2d3fd61a3f43ce4.webp","357":"../game-assets/images/7d5b8b53a3609e93040d25a1.webp","358":"../game-assets/images/7fc409a32bdc1e06ca18c725.webp","359":"../game-assets/images/ebb4c2fcb72a0d08a8094345.webp","361":"../game-assets/images/2558155f2dd994c392baf385.webp","362":"../game-assets/images/1830e5bc9d13f429f83827f4.webp","364":"../game-assets/images/d1c1d3c9ad47db40ced6f8db.webp","365":"../game-assets/images/7d2332cad9c349fe4a401412.webp","366":"../game-assets/images/3b417b1e711e08517952c67e.webp","367":"../game-assets/images/e724432f2ed4413135860d76.webp","368":"../game-assets/images/7d2332cad9c349fe4a401412.webp","369":"../game-assets/images/3b417b1e711e08517952c67e.webp","370":"../game-assets/images/e724432f2ed4413135860d76.webp","371":"../game-assets/images/7d2332cad9c349fe4a401412.webp","372":"../game-assets/images/3b417b1e711e08517952c67e.webp","373":"../game-assets/images/e724432f2ed4413135860d76.webp","374":"../game-assets/images/345549ecc0ddd6b73e4465b1.webp","375":"../game-assets/images/345549ecc0ddd6b73e4465b1.webp","376":"../game-assets/images/345549ecc0ddd6b73e4465b1.webp","377":"../game-assets/images/14017eff767b2b43073498b2.webp","378":"../game-assets/images/a4b57a3313a137f3b6bb42b9.webp","379":"../game-assets/images/f3e8179882ca11ae86f5a9a9.webp","380":"../game-assets/images/dfe1fdc732f6eb812ef57526.webp","381":"../game-assets/images/8b0758571af952b196c94741.webp","383":"../game-assets/images/de7732001d36c6e0780c609b.webp","384":"../game-assets/images/06c1de8ea5fb22c4f2be0ad3.webp","387":"../game-assets/images/7070a83638bffccbc439704b.webp","388":"../game-assets/images/7b95d4da8cb86e6f2ec8eafb.webp","389":"../game-assets/images/61a854259e9c7fc34fe7cdf0.webp","390":"../game-assets/images/15d889c85071f14f1a539b94.webp","391":"../game-assets/images/5efb5afa903e08449f9c30af.webp","392":"../game-assets/images/32605c23b1a75ea95e268211.webp","393":"../game-assets/images/769bc23820141c61e16c86c4.webp","394":"../game-assets/images/d0f11280f5d7ba372cd42b08.webp","396":"../game-assets/images/759ce8ee358cc57272d56c7a.webp","397":"../game-assets/images/fc770209809f5e11a827fe87.webp","404":"../game-assets/images/4c5f5f75c2d5d3882e28dcc2.webp","405":"../game-assets/images/9810fee72e3d6a5ac2b3942d.webp","1001":"../game-assets/images/8649aa8590be6314dd4522d8.webp","1002":"../game-assets/images/bf2ef608813406e9950799e5.webp","1004":"../game-assets/images/c32ffbb95fe09706b65c9521.webp","1005":"../game-assets/images/69620cba30251db81987e7e4.webp","1006":"../game-assets/images/c4f93f81938e155dbc380cd1.webp","1007":"../game-assets/images/19f959a8fb909adae8583dbc.webp","1009":"../game-assets/images/9ff191074521da34a0b8af4b.webp","1011":"../game-assets/images/adebfa22b8b974e92c08bd06.webp","1013":"../game-assets/images/9c6eb01b24dfc9882385ab45.webp","1015":"../game-assets/images/6d4d7ea3c8c985bc1211b044.webp","1018":"../game-assets/images/c784d52ba47fe2cf4a056de4.webp","1019":"../game-assets/images/a08f9d4b36f903a5bb8dd71a.webp","1020":"../game-assets/images/cb42db2c14904c8ab504c700.webp","1022":"../game-assets/images/9dfb020ab0502f255758eeb1.webp","1023":"../game-assets/images/ab5e33d5c3d012566521a605.webp","1025":"../game-assets/images/24f3fce8790f688b01032fb4.webp","1026":"../game-assets/images/6a157862f9df746ea9aa54ff.webp","1027":"../game-assets/images/d3a91110660e434ca92a4849.webp","1028":"../game-assets/images/5c19c446f6aaaa49546a0c51.webp","1029":"../game-assets/images/4957da939238fea84a1c56da.webp","1030":"../game-assets/images/888b32991dc96be669b83689.webp","1032":"../game-assets/images/1c3a0f7cd61e394d0e8458cd.webp","1034":"../game-assets/images/48531df2db4058f1179637b1.webp","1035":"../game-assets/images/e95ed214fd30eb44c024b1c9.webp","1036":"../game-assets/images/82d14e0bd4e16016b18199b7.webp","1037":"../game-assets/images/58950efc86af1a80c17f1ce9.webp","1038":"../game-assets/images/7070a83638bffccbc439704b.webp","1039":"../game-assets/images/ba3f4765c0f0cab5a64010ff.webp","1041":"../game-assets/images/c65f3d6d3ab1e09d94e895ce.webp","1042":"../game-assets/images/aa131608ffc943096139320f.webp","1044":"../game-assets/images/46bd2beca6099c3941aec25e.webp","1045":"../game-assets/images/a28a69e2548025ef89388630.webp","1046":"../game-assets/images/edae2c2f56e2625d77533913.webp","1047":"../game-assets/images/1db75e2f0bb8593d0d86fe25.webp","1048":"../game-assets/images/dc35766dadd376796e546160.webp","1050":"../game-assets/images/1b34ff8e62ee0586903f7ed8.webp","1051":"../game-assets/images/b3d0035a58c6e4e31f663423.webp","1052":"../game-assets/images/e010c1c56abeb08bfcf236dd.webp","1053":"../game-assets/images/d874c17191be78c2b08f6961.webp","1054":"../game-assets/images/b28503577880eff169d23750.webp","1056":"../game-assets/images/6f08ec0ebb8ca596e56c1051.webp","1057":"../game-assets/images/6f08ec0ebb8ca596e56c1051.webp","1058":"../game-assets/images/dfe19f4dfabc61997606fa1c.webp","1060":"../game-assets/images/72bbb5a9287cc8533936703c.webp","1061":"../game-assets/images/c5bf18dcd4958d4f4bfb831f.webp","1062":"../game-assets/images/184548c91ff10b67e7430fa5.webp","1063":"../game-assets/images/022864879a6347d22019415f.webp","1064":"../game-assets/images/cb42db2c14904c8ab504c700.webp","1066":"../game-assets/images/9a11221a572d4483d90804bd.webp","1067":"../game-assets/images/2bc0342d050926226dea343d.webp","1068":"../game-assets/images/bfc96d0d213724c9a9e024fc.webp","1069":"../game-assets/images/552c4eb7d077c02ce9e4e30c.webp","1070":"../game-assets/images/14a00495d8828bd63de6affc.webp","1071":"../game-assets/images/321ae8905edb2dfe2a5b75b1.webp","1072":"../game-assets/images/1f74275f8a89cccf15ed7ede.webp","1073":"../game-assets/images/0d970b3d74b1e4639032f7ec.webp","1074":"../game-assets/images/e1d5f4167bd1665db7855ef4.webp","1075":"../game-assets/images/49c79baf68ad8d7dc7e81af0.webp","1076":"../game-assets/images/d10848cd7969141e8ed3bc16.webp","1077":"../game-assets/images/50619ec68e07109b07f38eb9.webp","1079":"../game-assets/images/6b83ce3d14263329886c2821.webp","1080":"../game-assets/images/ce45dd89e5b71254e9c98044.webp","1081":"../game-assets/images/3db2f2d54aee4397f90bfe91.webp","1082":"../game-assets/images/9dfb020ab0502f255758eeb1.webp","1084":"../game-assets/images/e010c1c56abeb08bfcf236dd.webp","1085":"../game-assets/images/91bc0a3114f0384e60d00034.webp","1086":"../game-assets/images/3239bc56547c803011d6aa2d.webp","1087":"../game-assets/images/28cacf5909101661c74ebeaa.webp","1088":"../game-assets/images/0a4234243bbb28823fe9aea9.webp","1092":"../game-assets/images/64c4222775ccb7e6a5949277.webp","1095":"../game-assets/images/c408cd442ea8a22d258351ff.webp","1097":"../game-assets/images/bf71cb991aa44d8cb62cabe4.webp","1098":"../game-assets/images/448f65174766d8eb2ae5e77e.webp","1103":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","1104":"../game-assets/images/7ef08a5b66bf255bf527c846.webp","1105":"../game-assets/images/f09efa59bd2c7c3724517656.webp","1107":"../game-assets/images/b9b83e42bde11680771f9d49.webp","1108":"../game-assets/images/8a31427ab3b3a2d0aa57b0ae.webp","1112":"../game-assets/images/251d7654016f1e7dda720587.webp","1113":"../game-assets/images/b14463825ca2260c740b4bf8.webp","1115":"../game-assets/images/399fdd068bc817b82cae5754.webp","1116":"../game-assets/images/f23be9b5d3ebacdbb8bedc4e.webp","1118":"../game-assets/images/f73c0a48cfdf759a18fad55a.webp","1129":"../game-assets/images/e0be5b4bce62e64f583dd499.webp","1133":"../game-assets/images/1b34ff8e62ee0586903f7ed8.webp","1134":"../game-assets/images/55c3f3a51bba1ee0fe840ccd.webp","1136":"../game-assets/images/ae0e9caaeb70245346e8bf9f.webp","1138":"../game-assets/images/88514116bd2235f2875aa66d.webp","1141":"../game-assets/images/77e90a50aed901772babed55.webp","1149":"../game-assets/images/8fa8cbb99816c1817979bcd6.webp","1150":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","1151":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","1152":"../game-assets/images/2ba60670ce2a759e602bc482.webp","1154":"../game-assets/images/8fcb583445a3cb7eb8995c0d.webp","1156":"../game-assets/images/8fcb583445a3cb7eb8995c0d.webp","1170":"../game-assets/images/c0c24b372c4a0852e6e5db44.webp","1180":"../game-assets/images/9b2a10ebb81bf12dc47bf40d.webp","1181":"../game-assets/images/b3d0035a58c6e4e31f663423.webp","1187":"../game-assets/images/8ed75da4f82348cf62e48c3c.webp","1194":"../game-assets/images/e52149e0904a4dc31fc85005.webp","1195":"../game-assets/images/efb8dca6cd568169bce9985f.webp","1198":"../game-assets/images/ba91ea39989fd6c32c7bea43.webp","1204":"../game-assets/images/6179f8cd4bed7b0a280eda26.webp","1205":"../game-assets/images/208b6661bd19172325800c21.webp","1206":"../game-assets/images/208b6661bd19172325800c21.webp","1208":"../game-assets/images/9a091af255b77b8ad375c555.webp","1211":"../game-assets/images/5ae6fe344612ba28e90317dc.webp","1214":"../game-assets/images/9dfb020ab0502f255758eeb1.webp","1220":"../game-assets/images/c508ad1e87459a79c684b947.webp","1225":"../game-assets/images/9630e7746e09ad4f2b59daa0.webp","1237":"../game-assets/images/a5213a93b7219a88c33e39c2.webp","1238":"../game-assets/images/15d889c85071f14f1a539b94.webp","1243":"../game-assets/images/6b938defa8b6c1da6e3f056e.webp","1250":"../game-assets/images/50ed95cf762d946166e1df4f.webp","1301":"../game-assets/images/f6d2a33c726004a5c0e6205f.webp","1305":"../game-assets/images/4f2c0f533093fe18a7af5220.webp","1308":"../game-assets/images/3b4a4c5cfd3566c1fecb0ac1.webp","1310":"../game-assets/images/89c00b38f817f7adbdfb138a.webp","1311":"../game-assets/images/53f72ca207bae1601606035f.webp","1313":"../game-assets/images/5a4e0ad9c1e5464361c5af61.webp","1314":"../game-assets/images/412d2881d727e5d7d7470eb3.webp","1315":"../game-assets/images/f97d86488bc7f8a3abcfacf4.webp","1316":"../game-assets/images/39b51b8920460cbf8bf2a6da.webp","1317":"../game-assets/images/6b9f10d565af9f025f6d68e6.webp","1318":"../game-assets/images/349123e4faa75a10042ce880.webp","1319":"../game-assets/images/ca2ed4caccf774039bcd5b79.webp","1320":"../game-assets/images/6b9f10d565af9f025f6d68e6.webp","1321":"../game-assets/images/c8310e2a4b78105b7eecdcf8.webp","1322":"../game-assets/images/7ac0369ae54890de51d7a8f3.webp","1323":"../game-assets/images/5a65f63b291277e71d36907a.webp","1324":"../game-assets/images/f575a4dca5ea563d0349e1de.webp","1325":"../game-assets/images/36adb63780cb2009d6d19f94.webp","1326":"../game-assets/images/e25a90b279ae651ac0bcb05d.webp","1327":"../game-assets/images/13e98c4cb4f86b2372f26be2.webp","1328":"../game-assets/images/7ac0369ae54890de51d7a8f3.webp","1329":"../game-assets/images/6aee163db8c8683a6804dea5.webp","1330":"../game-assets/images/d0a78c046c97444bd1df151b.webp","1331":"../game-assets/images/c2ad1c851cfa7288382f5db9.webp","1332":"../game-assets/images/d160c6cfbbf2a0a615dd7e49.webp","1333":"../game-assets/images/d06347919c10acd1dabe929f.webp","1334":"../game-assets/images/765de34ffe731d5d5758c05a.webp","1335":"../game-assets/images/22113759d7079e078bfb0fae.webp","1336":"../game-assets/images/96f005c6e23e0f5d8157958a.webp","1337":"../game-assets/images/6494c7cbd150268c09bcdb3d.webp","1338":"../game-assets/images/a32df21afaccbdbde5abaa63.webp","1339":"../game-assets/images/69835896d0f2e4e2c13a3352.webp","1340":"../game-assets/images/862f6f9eb9f947b18b8ff65c.webp","1341":"../game-assets/images/e2275b258f05229056b2267e.webp","1342":"../game-assets/images/765de34ffe731d5d5758c05a.webp","1343":"../game-assets/images/42379cf133ec62d5cbfee67e.webp","1344":"../game-assets/images/a69e5bec907cca40a487aaa5.webp","1345":"../game-assets/images/1c3a0f7cd61e394d0e8458cd.webp","1346":"../game-assets/images/ae1636dc08e5448fed1f04e2.webp","1347":"../game-assets/images/48531df2db4058f1179637b1.webp","1348":"../game-assets/images/e75cf844059e987fdb1c9d92.webp","1349":"../game-assets/images/0ff4aad4ef499dce53624405.webp","1353":"../game-assets/images/51be57c70afb3032166181a8.webp","1356":"../game-assets/images/c7c2be5fe8ca26b46debabc3.webp","1358":"../game-assets/images/9e4ef07bf89aa8383679c800.webp","1361":"../game-assets/images/769bc23820141c61e16c86c4.webp","1372":"../game-assets/images/aae43e510e2577de773024a2.webp","1373":"../game-assets/images/b873b926504eb5517ad00d7a.webp","1375":"../game-assets/images/1daca15997bf612de92e0a9d.webp","1379":"../game-assets/images/862f6f9eb9f947b18b8ff65c.webp","1384":"../game-assets/images/6ba5c20f738ed467e3358b36.webp","1386":"../game-assets/images/b66a93093c082d523c0ce316.webp","1388":"../game-assets/images/bb5aa72d6a445d273e0c3ce3.webp","1389":"../game-assets/images/15e810034ae500eca03e5a67.webp","1390":"../game-assets/images/7cd9cfba091150defe5d2e09.webp","1391":"../game-assets/images/9dadf12c649da30c7bd4422e.webp","1392":"../game-assets/images/d8d0c45189fc982b78fe09b2.webp","1397":"../game-assets/images/c786ec12c97801890a4c63e3.webp","1400":"../game-assets/images/e25a90b279ae651ac0bcb05d.webp","1401":"../game-assets/images/75d514ebdcdc295f4f275e8f.webp","1402":"../game-assets/images/17f30731133d7bb4eb41811e.webp","1403":"../game-assets/images/33dbab56b03d26b15db40221.webp","1404":"../game-assets/images/8fd0699eb95943f71c55c391.webp","1405":"../game-assets/images/bfe389c35746f0011e19bd92.webp","1406":"../game-assets/images/4612c7664674795578ac4dbd.webp","1409":"../game-assets/images/2e5758af57f08f6506822b8b.webp","1411":"../game-assets/images/6b9f10d565af9f025f6d68e6.webp","1413":"../game-assets/images/c36687e724093318a40f3730.webp","1414":"../game-assets/images/9a091af255b77b8ad375c555.webp","1415":"../game-assets/images/aa474d2d070ff5ef7876c17c.webp","1416":"../game-assets/images/edae2c2f56e2625d77533913.webp","1418":"../game-assets/images/9eb394dfc4914ee9728958d7.webp","1420":"../game-assets/images/68ef6db5854e707e7fb3de88.webp","1421":"../game-assets/images/be42462f116e10b52c9f61d1.webp","1424":"../game-assets/images/f5ab615eb8cd69c4a1e78a3f.webp","1996":"../game-assets/images/6c5401056038e0622cc497db.webp","2001":"../game-assets/images/491138708da7d41e9da1da46.webp","2002":"../game-assets/images/5deac139eaec4d5d27f472ee.webp","2003":"../game-assets/images/619ab8e54346ccdf1d869de6.webp","2004":"../game-assets/images/3d730f5d9b5d787c486b3c08.webp","2005":"../game-assets/images/d874c17191be78c2b08f6961.webp","2006":"../game-assets/images/6d5f472a38033b73c80b0690.webp","2007":"../game-assets/images/7ec4a56a12343b4dac148a73.webp","2008":"../game-assets/images/7cdba0d0bc69315b636b9798.webp","2009":"../game-assets/images/78569ec3149a27089fdb5709.webp","2010":"../game-assets/images/9630e7746e09ad4f2b59daa0.webp","2016":"../game-assets/images/6a7fcacc13a42ec4e831bb75.webp","2018":"../game-assets/images/0c1d6b8bfe6ccd624bf4bd24.webp","2024":"../game-assets/images/3bd72ed5364d5fd80e9bff5d.webp","2026":"../game-assets/images/827d172def09060d3de28f7b.webp","2031":"../game-assets/images/deb52f80c4e9eb4f09182d1b.webp","2032":"../game-assets/images/ddf0aef80d2901e7eff6aae8.webp","2034":"../game-assets/images/aca29068355bb0abc2372784.webp","2042":"../game-assets/images/1064c9ed8b64bd4852f6fbbe.webp","2043":"../game-assets/images/c3632e4a1bbb599ab0d68ed1.webp","2046":"../game-assets/images/cc1deaea507f13e3e7025e1c.webp","2054":"../game-assets/images/b85e34b9016eca109e756a2a.webp","2055":"../game-assets/images/b85e34b9016eca109e756a2a.webp","2062":"../game-assets/images/b85e34b9016eca109e756a2a.webp","2063":"../game-assets/images/1245dde60ea7cac23c111381.webp","2064":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","2065":"../game-assets/images/9ce185c9f8a6dae1568d9941.webp","2072":"../game-assets/images/b85e34b9016eca109e756a2a.webp","2073":"../game-assets/images/39b2a6b0fdb591269327a9ba.webp","2076":"../game-assets/images/39b2a6b0fdb591269327a9ba.webp","2077":"../game-assets/images/a32df21afaccbdbde5abaa63.webp","2078":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","2080":"../game-assets/images/765de34ffe731d5d5758c05a.webp","2082":"../game-assets/images/80555fad67472d05cf508246.webp","2083":"../game-assets/images/84a21e595520144153b62e96.webp","2087":"../game-assets/images/888b32991dc96be669b83689.webp","2088":"../game-assets/images/1433a7f53f69c150a307ccde.webp","2089":"../game-assets/images/c560451d927dd938f7b845c7.webp","2091":"../game-assets/images/c5bf18dcd4958d4f4bfb831f.webp","2095":"../game-assets/images/3657929d3116c40b3a6e6f66.webp","2096":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","2097":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","2098":"../game-assets/images/a08f9d4b36f903a5bb8dd71a.webp","2099":"../game-assets/images/36adb63780cb2009d6d19f94.webp","2100":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","2102":"../game-assets/images/c20a2ff1681458542539028e.webp","2103":"../game-assets/images/7417a735ac4c7d28b8803ee1.webp","2104":"../game-assets/images/8fcd79c3d4d18e3ad66f7222.webp","2107":"../game-assets/images/f5b46601843aa51977a7f94d.webp","2108":"../game-assets/images/99c8c5bc3c1618e12b6af22e.webp","2109":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","2111":"../game-assets/images/aa474d2d070ff5ef7876c17c.webp","2115":"../game-assets/images/74aa70e0e01d0378e44ef5c6.webp","2116":"../game-assets/images/e0be5b4bce62e64f583dd499.webp","2118":"../game-assets/images/695cb22209abffa5fb1e03ad.webp","2119":"../game-assets/images/4bb9ccfea04841953dab55d7.webp","2123":"../game-assets/images/b85e34b9016eca109e756a2a.webp","2125":"../game-assets/images/39b2a6b0fdb591269327a9ba.webp","2126":"../game-assets/images/e010c1c56abeb08bfcf236dd.webp","2127":"../game-assets/images/f3a94d848788670dae8c78d0.webp","2128":"../game-assets/images/5e05ac699bd1dbaf40f0ba67.webp","2129":"../game-assets/images/e010c1c56abeb08bfcf236dd.webp","2131":"../game-assets/images/70c25113455db71ba1a6cffa.webp","2132":"../game-assets/images/990c31bf38234da1453cbd90.webp","2133":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","2134":"../game-assets/images/a69e5bec907cca40a487aaa5.webp","2135":"../game-assets/images/6b83ce3d14263329886c2821.webp","2136":"../game-assets/images/39b2a6b0fdb591269327a9ba.webp","2137":"../game-assets/images/0348a2b8e032c393d625931f.webp","2138":"../game-assets/images/39b2a6b0fdb591269327a9ba.webp","2139":"../game-assets/images/b65d32123dbc461d7f43eb3d.webp","2140":"../game-assets/images/6c5401056038e0622cc497db.webp","2141":"../game-assets/images/2cf58e22e098a1517c41762e.webp","2143":"../game-assets/images/96f005c6e23e0f5d8157958a.webp","2144":"../game-assets/images/39b2a6b0fdb591269327a9ba.webp","2148":"../game-assets/images/13e98c4cb4f86b2372f26be2.webp","2157":"../game-assets/images/210b4979bd9267ce3764a59b.webp","3004":"../game-assets/images/4bb9ccfea04841953dab55d7.webp","3016":"../game-assets/images/6bc1c601a472633a9fb58810.webp","3018":"../game-assets/images/cb7591b2972736805b282c60.webp","3025":"../game-assets/images/f97d86488bc7f8a3abcfacf4.webp","3036":"../game-assets/images/7cd9cfba091150defe5d2e09.webp","3039":"../game-assets/images/c3632e4a1bbb599ab0d68ed1.webp","3048":"../game-assets/images/6494c7cbd150268c09bcdb3d.webp","3049":"../game-assets/images/28721249bf38d3ae18e53263.webp","3051":"../game-assets/images/61a44e4b295516e184351b64.webp","3052":"../game-assets/images/aa474d2d070ff5ef7876c17c.webp","3053":"../game-assets/images/b85e34b9016eca109e756a2a.webp","3055":"../game-assets/images/78569ec3149a27089fdb5709.webp","3058":"../game-assets/images/d86948079d8f0c93fe613f0b.webp","3059":"../game-assets/images/3724e49bd5ac0d0e19a7fbe6.webp","3060":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","3063":"../game-assets/images/65ee15fc757f320bd075d2fd.webp","3071":"../game-assets/images/5a4e0ad9c1e5464361c5af61.webp","3075":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","3078":"../game-assets/images/2fc62c7f94b6a133a00a6eb4.webp","3079":"../game-assets/images/3546c36e97b38aa237b28f24.webp","3081":"../game-assets/images/8968ed9bd7320e9ad04da804.webp","3085":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","3086":"../game-assets/images/ef821172911d7368cc9c563b.webp","3088":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","3094":"../game-assets/images/118bf754870354827026934a.webp","3116":"../game-assets/images/7cd9cfba091150defe5d2e09.webp","3118":"../game-assets/images/943ad0fe5826b56dbccda831.webp","3121":"../game-assets/images/4be586f5f3174edd4e590060.webp","3123":"../game-assets/images/34ff31ac401b2bf16f419daa.webp","3129":"../game-assets/images/bb9893508b1cd5a28f4fe69d.webp","3131":"../game-assets/images/28721249bf38d3ae18e53263.webp","3132":"../game-assets/images/38fa9cf06eb788b00d9a7536.webp","3134":"../game-assets/images/13e98c4cb4f86b2372f26be2.webp","3149":"../game-assets/images/c2ad1c851cfa7288382f5db9.webp","3150":"../game-assets/images/a32df21afaccbdbde5abaa63.webp","3159":"../game-assets/images/0ff4aad4ef499dce53624405.webp","3163":"../game-assets/images/0e776ad97620620ca2f36a51.webp","3170":"../game-assets/images/91915cb2fdabdec39a3c246e.webp","3171":"../game-assets/images/91915cb2fdabdec39a3c246e.webp","3172":"../game-assets/images/91915cb2fdabdec39a3c246e.webp","3173":"../game-assets/images/91915cb2fdabdec39a3c246e.webp","3176":"../game-assets/images/91915cb2fdabdec39a3c246e.webp","3262":"../game-assets/images/3e282dbb7f955fb3af3f1eab.webp","3263":"../game-assets/images/832dfd0a1ac96e49076c5c30.webp","3264":"../game-assets/images/b39df3be80c23087b2a3b827.webp","3265":"../game-assets/images/2aa8de08462cebfbf232dd8d.webp","7001":"../game-assets/images/ecc120e328144171490cc1b9.webp","7002":"../game-assets/images/4aed7dd4ee4f1c3956fd2aa5.webp","7003":"../game-assets/images/af1a587b2a896fbe54618f8f.webp","7004":"../game-assets/images/ecc120e328144171490cc1b9.webp","7005":"../game-assets/images/44734ab7079ea7749265eca8.webp","7006":"../game-assets/images/c9bdc083da30216d26e758df.webp","7007":"../game-assets/images/cb927165bfad22b6965466de.webp","7008":"../game-assets/images/b91dcfdfe1b9515a23b81266.webp","7009":"../game-assets/images/b09b186caf5bc9969aed32f8.webp","7010":"../game-assets/images/4aed7dd4ee4f1c3956fd2aa5.webp","7011":"../game-assets/images/af1a587b2a896fbe54618f8f.webp","7012":"../game-assets/images/af1a587b2a896fbe54618f8f.webp","7013":"../game-assets/images/1c3a0f7cd61e394d0e8458cd.webp","7014":"../game-assets/images/c9bdc083da30216d26e758df.webp","7015":"../game-assets/images/c9bdc083da30216d26e758df.webp","12317":"../game-assets/images/c6cc1875c4c5b7a45244ebae.webp"};
const __embedded = {"matches":[],"catalog":{"champion":{"1":{"id":1,"name":"安妮","key":"Annie"},"2":{"id":2,"name":"奥拉夫","key":"Olaf"},"3":{"id":3,"name":"加里奥","key":"Galio"},"4":{"id":4,"name":"崔斯特","key":"TwistedFate"},"5":{"id":5,"name":"赵信","key":"XinZhao"},"6":{"id":6,"name":"厄加特","key":"Urgot"},"7":{"id":7,"name":"乐芙兰","key":"Leblanc"},"8":{"id":8,"name":"弗拉基米尔","key":"Vladimir"},"9":{"id":9,"name":"费德提克","key":"FiddleSticks"},"10":{"id":10,"name":"凯尔","key":"Kayle"},"11":{"id":11,"name":"易","key":"MasterYi"},"12":{"id":12,"name":"阿利斯塔","key":"Alistar"},"13":{"id":13,"name":"瑞兹","key":"Ryze"},"14":{"id":14,"name":"赛恩","key":"Sion"},"15":{"id":15,"name":"希维尔","key":"Sivir"},"16":{"id":16,"name":"索拉卡","key":"Soraka"},"17":{"id":17,"name":"提莫","key":"Teemo"},"18":{"id":18,"name":"崔丝塔娜","key":"Tristana"},"19":{"id":19,"name":"沃里克","key":"Warwick"},"20":{"id":20,"name":"努努和威朗普","key":"Nunu"},"21":{"id":21,"name":"厄运小姐","key":"MissFortune"},"22":{"id":22,"name":"艾希","key":"Ashe"},"23":{"id":23,"name":"泰达米尔","key":"Tryndamere"},"24":{"id":24,"name":"贾克斯","key":"Jax"},"25":{"id":25,"name":"莫甘娜","key":"Morgana"},"26":{"id":26,"name":"基兰","key":"Zilean"},"27":{"id":27,"name":"辛吉德","key":"Singed"},"28":{"id":28,"name":"伊芙琳","key":"Evelynn"},"29":{"id":29,"name":"图奇","key":"Twitch"},"30":{"id":30,"name":"卡尔萨斯","key":"Karthus"},"31":{"id":31,"name":"科加斯","key":"Chogath"},"32":{"id":32,"name":"阿木木","key":"Amumu"},"33":{"id":33,"name":"拉莫斯","key":"Rammus"},"34":{"id":34,"name":"艾尼维亚","key":"Anivia"},"35":{"id":35,"name":"萨科","key":"Shaco"},"36":{"id":36,"name":"蒙多医生","key":"DrMundo"},"37":{"id":37,"name":"娑娜","key":"Sona"},"38":{"id":38,"name":"卡萨丁","key":"Kassadin"},"39":{"id":39,"name":"艾瑞莉娅","key":"Irelia"},"40":{"id":40,"name":"迦娜","key":"Janna"},"41":{"id":41,"name":"普朗克","key":"Gangplank"},"42":{"id":42,"name":"库奇","key":"Corki"},"43":{"id":43,"name":"卡尔玛","key":"Karma"},"44":{"id":44,"name":"塔里克","key":"Taric"},"45":{"id":45,"name":"维迦","key":"Veigar"},"48":{"id":48,"name":"特朗德尔","key":"Trundle"},"50":{"id":50,"name":"斯维因","key":"Swain"},"51":{"id":51,"name":"凯特琳","key":"Caitlyn"},"53":{"id":53,"name":"布里茨","key":"Blitzcrank"},"54":{"id":54,"name":"墨菲特","key":"Malphite"},"55":{"id":55,"name":"卡特琳娜","key":"Katarina"},"56":{"id":56,"name":"魔腾","key":"Nocturne"},"57":{"id":57,"name":"茂凯","key":"Maokai"},"58":{"id":58,"name":"雷克顿","key":"Renekton"},"59":{"id":59,"name":"嘉文四世","key":"JarvanIV"},"60":{"id":60,"name":"伊莉丝","key":"Elise"},"61":{"id":61,"name":"奥莉安娜","key":"Orianna"},"62":{"id":62,"name":"孙悟空","key":"MonkeyKing"},"63":{"id":63,"name":"布兰德","key":"Brand"},"64":{"id":64,"name":"李青","key":"LeeSin"},"67":{"id":67,"name":"薇恩","key":"Vayne"},"68":{"id":68,"name":"兰博","key":"Rumble"},"69":{"id":69,"name":"卡西奥佩娅","key":"Cassiopeia"},"72":{"id":72,"name":"斯卡纳","key":"Skarner"},"74":{"id":74,"name":"黑默丁格","key":"Heimerdinger"},"75":{"id":75,"name":"内瑟斯","key":"Nasus"},"76":{"id":76,"name":"奈德丽","key":"Nidalee"},"77":{"id":77,"name":"乌迪尔","key":"Udyr"},"78":{"id":78,"name":"波比","key":"Poppy"},"79":{"id":79,"name":"古拉加斯","key":"Gragas"},"80":{"id":80,"name":"潘森","key":"Pantheon"},"81":{"id":81,"name":"伊泽瑞尔","key":"Ezreal"},"82":{"id":82,"name":"莫德凯撒","key":"Mordekaiser"},"83":{"id":83,"name":"约里克","key":"Yorick"},"84":{"id":84,"name":"阿卡丽","key":"Akali"},"85":{"id":85,"name":"凯南","key":"Kennen"},"86":{"id":86,"name":"盖伦","key":"Garen"},"89":{"id":89,"name":"蕾欧娜","key":"Leona"},"90":{"id":90,"name":"玛尔扎哈","key":"Malzahar"},"91":{"id":91,"name":"泰隆","key":"Talon"},"92":{"id":92,"name":"锐雯","key":"Riven"},"96":{"id":96,"name":"克格莫","key":"KogMaw"},"98":{"id":98,"name":"慎","key":"Shen"},"99":{"id":99,"name":"拉克丝","key":"Lux"},"101":{"id":101,"name":"泽拉斯","key":"Xerath"},"102":{"id":102,"name":"希瓦娜","key":"Shyvana"},"103":{"id":103,"name":"阿狸","key":"Ahri"},"104":{"id":104,"name":"格雷福斯","key":"Graves"},"105":{"id":105,"name":"菲兹","key":"Fizz"},"106":{"id":106,"name":"沃利贝尔","key":"Volibear"},"107":{"id":107,"name":"雷恩加尔","key":"Rengar"},"110":{"id":110,"name":"韦鲁斯","key":"Varus"},"111":{"id":111,"name":"诺提勒斯","key":"Nautilus"},"112":{"id":112,"name":"维克托","key":"Viktor"},"113":{"id":113,"name":"瑟庄妮","key":"Sejuani"},"114":{"id":114,"name":"菲奥娜","key":"Fiora"},"115":{"id":115,"name":"吉格斯","key":"Ziggs"},"117":{"id":117,"name":"璐璐","key":"Lulu"},"119":{"id":119,"name":"德莱文","key":"Draven"},"120":{"id":120,"name":"赫卡里姆","key":"Hecarim"},"121":{"id":121,"name":"卡兹克","key":"Khazix"},"122":{"id":122,"name":"德莱厄斯","key":"Darius"},"126":{"id":126,"name":"杰斯","key":"Jayce"},"127":{"id":127,"name":"丽桑卓","key":"Lissandra"},"131":{"id":131,"name":"黛安娜","key":"Diana"},"133":{"id":133,"name":"奎因","key":"Quinn"},"134":{"id":134,"name":"辛德拉","key":"Syndra"},"136":{"id":136,"name":"奥瑞利安·索尔","key":"AurelionSol"},"141":{"id":141,"name":"凯隐","key":"Kayn"},"142":{"id":142,"name":"佐伊","key":"Zoe"},"143":{"id":143,"name":"婕拉","key":"Zyra"},"145":{"id":145,"name":"卡莎","key":"Kaisa"},"147":{"id":147,"name":"萨勒芬妮","key":"Seraphine"},"150":{"id":150,"name":"纳尔","key":"Gnar"},"154":{"id":154,"name":"扎克","key":"Zac"},"157":{"id":157,"name":"亚索","key":"Yasuo"},"161":{"id":161,"name":"维克兹","key":"Velkoz"},"163":{"id":163,"name":"塔莉垭","key":"Taliyah"},"164":{"id":164,"name":"卡蜜尔","key":"Camille"},"166":{"id":166,"name":"阿克尚","key":"Akshan"},"200":{"id":200,"name":"卑尔维斯","key":"Belveth"},"201":{"id":201,"name":"布隆","key":"Braum"},"202":{"id":202,"name":"烬","key":"Jhin"},"203":{"id":203,"name":"千珏","key":"Kindred"},"221":{"id":221,"name":"泽丽","key":"Zeri"},"222":{"id":222,"name":"金克丝","key":"Jinx"},"223":{"id":223,"name":"塔姆","key":"TahmKench"},"233":{"id":233,"name":"贝蕾亚","key":"Briar"},"234":{"id":234,"name":"佛耶戈","key":"Viego"},"235":{"id":235,"name":"赛娜","key":"Senna"},"236":{"id":236,"name":"卢锡安","key":"Lucian"},"238":{"id":238,"name":"劫","key":"Zed"},"240":{"id":240,"name":"克烈","key":"Kled"},"245":{"id":245,"name":"艾克","key":"Ekko"},"246":{"id":246,"name":"奇亚娜","key":"Qiyana"},"254":{"id":254,"name":"蔚","key":"Vi"},"266":{"id":266,"name":"亚托克斯","key":"Aatrox"},"267":{"id":267,"name":"娜美","key":"Nami"},"268":{"id":268,"name":"阿兹尔","key":"Azir"},"350":{"id":350,"name":"悠米","key":"Yuumi"},"360":{"id":360,"name":"莎弥拉","key":"Samira"},"412":{"id":412,"name":"锤石","key":"Thresh"},"420":{"id":420,"name":"俄洛伊","key":"Illaoi"},"421":{"id":421,"name":"雷克塞","key":"RekSai"},"427":{"id":427,"name":"艾翁","key":"Ivern"},"429":{"id":429,"name":"卡莉丝塔","key":"Kalista"},"432":{"id":432,"name":"巴德","key":"Bard"},"497":{"id":497,"name":"洛","key":"Rakan"},"498":{"id":498,"name":"霞","key":"Xayah"},"516":{"id":516,"name":"奥恩","key":"Ornn"},"517":{"id":517,"name":"塞拉斯","key":"Sylas"},"518":{"id":518,"name":"妮蔻","key":"Neeko"},"523":{"id":523,"name":"厄斐琉斯","key":"Aphelios"},"526":{"id":526,"name":"芮尔","key":"Rell"},"555":{"id":555,"name":"派克","key":"Pyke"},"711":{"id":711,"name":"薇古丝","key":"Vex"},"777":{"id":777,"name":"永恩","key":"Yone"},"799":{"id":799,"name":"安蓓萨","key":"Ambessa"},"800":{"id":800,"name":"梅尔","key":"Mel"},"804":{"id":804,"name":"芸阿娜","key":"Yunara"},"805":{"id":805,"name":"洛克","key":"Locke"},"875":{"id":875,"name":"瑟提","key":"Sett"},"876":{"id":876,"name":"莉莉娅","key":"Lillia"},"887":{"id":887,"name":"格温","key":"Gwen"},"888":{"id":888,"name":"烈娜塔 · 戈拉斯克","key":"Renata"},"893":{"id":893,"name":"阿萝拉","key":"Aurora"},"895":{"id":895,"name":"尼菈","key":"Nilah"},"897":{"id":897,"name":"奎桑提","key":"KSante"},"901":{"id":901,"name":"斯莫德","key":"Smolder"},"902":{"id":902,"name":"米利欧","key":"Milio"},"904":{"id":904,"name":"亚恒","key":"Zaahen"},"910":{"id":910,"name":"彗","key":"Hwei"},"950":{"id":950,"name":"纳亚菲利","key":"Naafiri"}},"item":{"1001":{"id":1001,"name":"鞋子","key":"item1001","price":300},"1004":{"id":1004,"name":"仙女护符","key":"item1004","price":200},"1006":{"id":1006,"name":"治疗宝珠","key":"item1006","price":300},"1011":{"id":1011,"name":"巨人腰带","key":"item1011","price":900},"1018":{"id":1018,"name":"灵巧披风","key":"item1018","price":600},"1026":{"id":1026,"name":"爆裂魔杖","key":"item1026","price":850},"1027":{"id":1027,"name":"蓝水晶","key":"item1027","price":300},"1028":{"id":1028,"name":"红水晶","key":"item1028","price":400},"1029":{"id":1029,"name":"布甲","key":"item1029","price":300},"1031":{"id":1031,"name":"锁子甲","key":"item1031","price":800},"1033":{"id":1033,"name":"抗魔斗篷","key":"item1033","price":400},"1035":{"id":1035,"name":"灰烬小刀","key":"item1035","price":350},"1036":{"id":1036,"name":"长剑","key":"item1036","price":350},"1037":{"id":1037,"name":"十字镐","key":"item1037","price":875},"1038":{"id":1038,"name":"暴风之剑","key":"item1038","price":1300},"1039":{"id":1039,"name":"冰雹刀刃","key":"item1039","price":350},"1040":{"id":1040,"name":"黑曜石锋刃","key":"item1040","price":350},"1042":{"id":1042,"name":"短剑","key":"item1042","price":250},"1043":{"id":1043,"name":"反曲之弓","key":"item1043","price":700},"1052":{"id":1052,"name":"增幅典籍","key":"item1052","price":400},"1053":{"id":1053,"name":"吸血鬼节杖","key":"item1053","price":900},"1054":{"id":1054,"name":"多兰之盾","key":"item1054","price":450},"1055":{"id":1055,"name":"多兰之刃","key":"item1055","price":450},"1056":{"id":1056,"name":"多兰之戒","key":"item1056","price":400},"1057":{"id":1057,"name":"负极斗篷","key":"item1057","price":850},"1058":{"id":1058,"name":"无用大棒","key":"item1058","price":1200},"1082":{"id":1082,"name":"黑暗封印","key":"item1082","price":350},"1083":{"id":1083,"name":"萃取","key":"item1083","price":450},"1086":{"id":1086,"name":"多兰之弓","key":"item1086","price":400},"1090":{"id":1090,"name":"任务：上路","key":"item1090"},"1091":{"id":1091,"name":"任务：中路","key":"item1091"},"1092":{"id":1092,"name":"任务：下路","key":"item1092"},"1093":{"id":1093,"name":"任务：辅助","key":"item1093"},"1094":{"id":1094,"name":"任务：打野","key":"item1094"},"1101":{"id":1101,"name":"焰爪猫幼崽","key":"item1101","price":450},"1102":{"id":1102,"name":"风行狐幼体","key":"item1102","price":450},"1103":{"id":1103,"name":"踏苔蜥幼苗","key":"item1103","price":450},"1104":{"id":1104,"name":"先锋之眼","key":"item1104"},"1105":{"id":1105,"name":"踏苔蜥幼苗","key":"item1105","price":450},"1106":{"id":1106,"name":"风行狐幼体","key":"item1106","price":450},"1107":{"id":1107,"name":"焰爪猫幼崽","key":"item1107","price":450},"1111":{"id":1111,"name":"嘉文一世之靴","key":"item1111","price":300},"1120":{"id":1120,"name":"多兰之盔","key":"item1120","price":450},"1200":{"id":1200,"name":"上路任务","key":"item1200"},"1201":{"id":1201,"name":"中路任务","key":"item1201"},"1202":{"id":1202,"name":"下路任务","key":"item1202"},"1203":{"id":1203,"name":"辅助任务","key":"item1203"},"1204":{"id":1204,"name":"打野任务","key":"item1204"},"1205":{"id":1205,"name":"打野任务奖励","key":"item1205"},"1206":{"id":1206,"name":"中路任务奖励","key":"item1206"},"1207":{"id":1207,"name":"下路任务奖励","key":"item1207"},"1208":{"id":1208,"name":"辅助任务奖励","key":"item1208"},"1209":{"id":1209,"name":"打野任务奖励","key":"item1209"},"1210":{"id":1210,"name":"打野任务奖励","key":"item1210"},"1211":{"id":1211,"name":"打野任务奖励","key":"item1211"},"1220":{"id":1220,"name":"解封的传送 (上路任务奖励)","key":"item1220"},"1221":{"id":1221,"name":"上路任务奖励","key":"item1221"},"1222":{"id":1222,"name":"上路任务","key":"item1222"},"1500":{"id":1500,"name":"穿透型子弹","key":"item1500"},"1501":{"id":1501,"name":"防御工事","key":"item1501"},"1502":{"id":1502,"name":"加固城防","key":"item1502"},"1503":{"id":1503,"name":"典狱官之眼","key":"item1503"},"1504":{"id":1504,"name":"前卫","key":"item1504"},"1505":{"id":1505,"name":"加固城防","key":"item1505"},"1506":{"id":1506,"name":"加固城防","key":"item1506"},"1507":{"id":1507,"name":"过载","key":"item1507"},"1508":{"id":1508,"name":"反防御塔袜子","key":"item1508"},"1509":{"id":1509,"name":"嗜好","key":"item1509"},"1510":{"id":1510,"name":"弗瑞克风格的嗜好","key":"item1510"},"1511":{"id":1511,"name":"超级士兵 装甲","key":"item1511"},"1512":{"id":1512,"name":"超级士兵 能量场","key":"item1512"},"1515":{"id":1515,"name":"防御塔镀层","key":"item1515"},"1516":{"id":1516,"name":"建筑物赏金","key":"item1516"},"1517":{"id":1517,"name":"建筑物赏金","key":"item1517"},"1518":{"id":1518,"name":"建筑物赏金","key":"item1518"},"1519":{"id":1519,"name":"建筑物赏金","key":"item1519"},"1520":{"id":1520,"name":"过载 - 嚎哭深渊 ","key":"item1520"},"1521":{"id":1521,"name":"钢铁防线","key":"item1521"},"1522":{"id":1522,"name":"防御塔威力升温","key":"item1522"},"1523":{"id":1523,"name":"过载充能","key":"item1523"},"1524":{"id":1524,"name":"增生","key":"item1524"},"2001":{"id":2001,"name":"回城","key":"item2001","price":60},"2002":{"id":2002,"name":"强化回城","key":"item2002","price":60},"2003":{"id":2003,"name":"生命药水","key":"item2003","price":50},"2007":{"id":2007,"name":"禁用回城","key":"item2007","price":60},"2010":{"id":2010,"name":"永续意志夹心饼干","key":"item2010","price":50},"2015":{"id":2015,"name":"吉尔菲艾斯碎片","key":"item2015","price":700},"2019":{"id":2019,"name":"钢铁印章","key":"item2019","price":1100},"2020":{"id":2020,"name":"残暴之力","key":"item2020","price":1337},"2021":{"id":2021,"name":"掘道钻头","key":"item2021","price":1150},"2022":{"id":2022,"name":"荧尘","key":"item2022","price":250},"2031":{"id":2031,"name":"复用型药水","key":"item2031","price":150},"2033":{"id":2033,"name":"腐败药水","key":"item2033","price":500},"2049":{"id":2049,"name":"守护者护符","key":"item2049","price":500},"2050":{"id":2050,"name":"守护者法衣","key":"item2050","price":500},"2051":{"id":2051,"name":"守护者号角","key":"item2051","price":950},"2052":{"id":2052,"name":"魄罗佳肴","key":"item2052"},"2055":{"id":2055,"name":"控制守卫","key":"item2055","price":75},"2056":{"id":2056,"name":"侦察守卫","key":"item2056","price":40},"2065":{"id":2065,"name":"舒瑞娅的战歌","key":"item2065","core":1,"price":2200},"2138":{"id":2138,"name":"钢铁合剂","key":"item2138","price":500},"2139":{"id":2139,"name":"巫术合剂","key":"item2139","price":500},"2140":{"id":2140,"name":"愤怒合剂","key":"item2140","price":500},"2141":{"id":2141,"name":"帽子饮品","key":"item2141","price":300},"2142":{"id":2142,"name":"威能饮品","key":"item2142","price":500},"2143":{"id":2143,"name":"活力饮品","key":"item2143","price":500},"2144":{"id":2144,"name":"急速饮品","key":"item2144","price":500},"2145":{"id":2145,"name":"幸运骰子","key":"item2145"},"2146":{"id":2146,"name":"增强版幸运骰子","key":"item2146"},"2147":{"id":2147,"name":"强化符文等级","key":"item2147","price":1250},"2150":{"id":2150,"name":"技能合剂","key":"item2150"},"2151":{"id":2151,"name":"贪财合剂","key":"item2151","price":50},"2152":{"id":2152,"name":"原力合剂","key":"item2152","price":50},"2161":{"id":2161,"name":"班德尔威能饮品","key":"item2161","price":1000},"2162":{"id":2162,"name":"班德尔活力饮品","key":"item2162","price":1000},"2163":{"id":2163,"name":"班德尔急速饮品","key":"item2163","price":1000},"2403":{"id":2403,"name":"小兵去质器","key":"item2403"},"2420":{"id":2420,"name":"探索者的护臂","key":"item2420","price":1600},"2421":{"id":2421,"name":"碎裂的护臂","key":"item2421","price":1600},"2422":{"id":2422,"name":"有点神奇之鞋","key":"item2422","price":300},"2501":{"id":2501,"name":"霸王血铠","key":"item2501","core":1,"price":3300},"2502":{"id":2502,"name":"无终恨意","key":"item2502","core":1,"price":2800},"2503":{"id":2503,"name":"黯炎火炬","key":"item2503","core":1,"price":2800},"2504":{"id":2504,"name":"败魔","key":"item2504","core":1,"price":2900},"2508":{"id":2508,"name":"命定灰烬","key":"item2508","price":900},"2510":{"id":2510,"name":"黄昏与黎明","key":"item2510","core":1,"price":3100},"2512":{"id":2512,"name":"猎魔人弩箭","key":"item2512","core":1,"price":2650},"2517":{"id":2517,"name":"无穷饥渴","key":"item2517","core":1,"price":3100},"2520":{"id":2520,"name":"破垒者","key":"item2520","core":1,"price":3000},"2522":{"id":2522,"name":"实现器","key":"item2522","core":1,"price":2800},"2523":{"id":2523,"name":"海克斯镜片 C44","key":"item2523","core":1,"price":2800},"2524":{"id":2524,"name":"班德尔音管","key":"item2524","core":1,"price":2300},"2525":{"id":2525,"name":"原生质护带","key":"item2525","core":1,"price":2600},"2526":{"id":2526,"name":"耳语头环","key":"item2526","core":1,"price":2250},"2530":{"id":2530,"name":"歌之权冠","key":"item2530","core":1,"price":2250},"3001":{"id":3001,"name":"薄暮法袍","key":"item3001","core":1,"price":2300},"3002":{"id":3002,"name":"引路者","key":"item3002","core":1,"price":2400},"3003":{"id":3003,"name":"大天使之杖","key":"item3003","core":1,"price":2900},"3004":{"id":3004,"name":"魔宗","key":"item3004","core":1,"price":2900},"3005":{"id":3005,"name":"鬼蟹","key":"item3005","price":1000},"3006":{"id":3006,"name":"狂战士胫甲","key":"item3006","price":1100},"3008":{"id":3008,"name":"暴食胫甲","key":"item3008","price":1100},"3009":{"id":3009,"name":"轻灵之靴","key":"item3009","price":1000},"3010":{"id":3010,"name":"共生鞋鱼","key":"item3010","price":900},"3011":{"id":3011,"name":"炼金科技纯化器","key":"item3011","core":1,"price":1900},"3012":{"id":3012,"name":"祝福圣杯","key":"item3012","price":900},"3013":{"id":3013,"name":"灵犀众魂","key":"item3013","price":900},"3020":{"id":3020,"name":"法师之靴","key":"item3020","price":1100},"3023":{"id":3023,"name":"生命水井坠饰","key":"item3023","price":1050},"3024":{"id":3024,"name":"冰川圆盾","key":"item3024","price":900},"3026":{"id":3026,"name":"守护天使","key":"item3026","core":1,"price":3200},"3031":{"id":3031,"name":"无尽之刃","key":"item3031","core":1,"price":3500},"3032":{"id":3032,"name":"育恩塔尔荒野箭","key":"item3032","core":1,"price":3000},"3033":{"id":3033,"name":"凡性的提醒","key":"item3033","core":1,"price":3000},"3035":{"id":3035,"name":"最后的轻语","key":"item3035","price":1450},"3036":{"id":3036,"name":"多米尼克领主的致意","key":"item3036","core":1,"price":3300},"3039":{"id":3039,"name":"阿塔玛的清算","key":"item3039","core":1,"price":2900},"3040":{"id":3040,"name":"炽天使之拥","key":"item3040","core":1,"price":2900},"3041":{"id":3041,"name":"梅贾的窃魂卷","key":"item3041","core":1,"price":1500},"3042":{"id":3042,"name":"魔切","key":"item3042","core":1,"price":2900},"3044":{"id":3044,"name":"净蚀","key":"item3044","price":1100},"3046":{"id":3046,"name":"幻影之舞","key":"item3046","core":1,"price":2650},"3047":{"id":3047,"name":"铁板靴","key":"item3047","price":1200},"3050":{"id":3050,"name":"基克的聚合","key":"item3050","core":1,"price":2200},"3051":{"id":3051,"name":"缚炉之斧","key":"item3051","price":1200},"3053":{"id":3053,"name":"斯特拉克的挑战护手","key":"item3053","core":1,"price":3200},"3057":{"id":3057,"name":"耀光","key":"item3057","price":900},"3065":{"id":3065,"name":"振奋盔甲","key":"item3065","core":1,"price":2700},"3066":{"id":3066,"name":"带翼的月板甲","key":"item3066","price":800},"3067":{"id":3067,"name":"燃烧宝石","key":"item3067","price":800},"3068":{"id":3068,"name":"日炎圣盾","key":"item3068","core":1,"price":2800},"3070":{"id":3070,"name":"女神之泪","key":"item3070","price":400},"3071":{"id":3071,"name":"黑色切割者","key":"item3071","core":1,"price":3000},"3072":{"id":3072,"name":"饮血剑","key":"item3072","core":1,"price":3400},"3073":{"id":3073,"name":"海克斯注力刚壁","key":"item3073","core":1,"price":3000},"3074":{"id":3074,"name":"贪欲九头蛇","key":"item3074","core":1,"price":3300},"3075":{"id":3075,"name":"荆棘之甲","key":"item3075","core":1,"price":2450},"3076":{"id":3076,"name":"棘刺背心","key":"item3076","price":800},"3077":{"id":3077,"name":"提亚马特","key":"item3077","price":1200},"3078":{"id":3078,"name":"三相之力","key":"item3078","core":1,"price":3333},"3082":{"id":3082,"name":"守望者铠甲","key":"item3082","price":1000},"3083":{"id":3083,"name":"狂徒铠甲","key":"item3083","core":1,"price":3100},"3084":{"id":3084,"name":"心之钢","key":"item3084","core":1,"price":3000},"3085":{"id":3085,"name":"卢安娜的飓风","key":"item3085","core":1,"price":2650},"3086":{"id":3086,"name":"狂热","key":"item3086","price":1200},"3087":{"id":3087,"name":"斯塔缇克电刃","key":"item3087","core":1,"price":3000},"3089":{"id":3089,"name":"灭世者的死亡之帽","key":"item3089","core":1,"price":3500},"3091":{"id":3091,"name":"智慧末刃","key":"item3091","core":1,"price":2800},"3094":{"id":3094,"name":"疾射火炮","key":"item3094","core":1,"price":2650},"3095":{"id":3095,"name":"岚切","key":"item3095","core":1,"price":3200},"3097":{"id":3097,"name":"岚切","key":"item3097"},"3100":{"id":3100,"name":"巫妖之祸","key":"item3100","core":1,"price":2900},"3102":{"id":3102,"name":"女妖面纱","key":"item3102","core":1,"price":3000},"3105":{"id":3105,"name":"军团圣盾","key":"item3105","price":1100},"3107":{"id":3107,"name":"救赎","key":"item3107","core":1,"price":2300},"3108":{"id":3108,"name":"恶魔法典","key":"item3108","price":850},"3109":{"id":3109,"name":"骑士之誓","key":"item3109","core":1,"price":2300},"3110":{"id":3110,"name":"冰霜之心","key":"item3110","core":1,"price":2500},"3111":{"id":3111,"name":"水银之靴","key":"item3111","price":1250},"3112":{"id":3112,"name":"守护者法球","key":"item3112","price":950},"3113":{"id":3113,"name":"以太精魂","key":"item3113","price":900},"3114":{"id":3114,"name":"禁忌雕像","key":"item3114","price":600},"3115":{"id":3115,"name":"纳什之牙","key":"item3115","core":1,"price":2900},"3116":{"id":3116,"name":"瑞莱的冰晶节杖","key":"item3116","core":1,"price":2600},"3117":{"id":3117,"name":"疾行之靴","key":"item3117","price":1000},"3118":{"id":3118,"name":"残疫","key":"item3118","core":1,"price":2700},"3119":{"id":3119,"name":"凛冬之临","key":"item3119","core":1,"price":2400},"3121":{"id":3121,"name":"末日寒冬","key":"item3121","core":1,"price":2400},"3123":{"id":3123,"name":"死刑宣告","key":"item3123","price":800},"3124":{"id":3124,"name":"鬼索的狂暴之刃","key":"item3124","core":1,"price":3000},"3128":{"id":3128,"name":"冥火之拥","key":"item3128","core":1,"price":2900},"3131":{"id":3131,"name":"神圣之剑","key":"item3131","core":1,"price":2300},"3133":{"id":3133,"name":"考尔菲德的战锤","key":"item3133","price":1050},"3134":{"id":3134,"name":"锯齿短匕","key":"item3134","price":1000},"3135":{"id":3135,"name":"虚空之杖","key":"item3135","core":1,"price":3000},"3137":{"id":3137,"name":"蜕生","key":"item3137","core":1,"price":3000},"3139":{"id":3139,"name":"水银弯刀","key":"item3139","core":1,"price":3200},"3140":{"id":3140,"name":"水银饰带","key":"item3140","price":1300},"3142":{"id":3142,"name":"幽梦之灵","key":"item3142","core":1,"price":2800},"3143":{"id":3143,"name":"兰顿之兆","key":"item3143","core":1,"price":2700},"3144":{"id":3144,"name":"斥候弹弓","key":"item3144","price":600},"3145":{"id":3145,"name":"海克斯科技发电机","key":"item3145","price":1100},"3146":{"id":3146,"name":"海克斯科技枪刃","key":"item3146","core":1,"price":3000},"3147":{"id":3147,"name":"幽魂面具","key":"item3147","price":1300},"3152":{"id":3152,"name":"海克斯科技火箭腰带","key":"item3152","core":1,"price":2650},"3153":{"id":3153,"name":"破败王者之刃","key":"item3153","core":1,"price":3200},"3155":{"id":3155,"name":"海克斯饮魔刀","key":"item3155","price":1300},"3156":{"id":3156,"name":"玛莫提乌斯之噬","key":"item3156","core":1,"price":3100},"3157":{"id":3157,"name":"中娅沙漏","key":"item3157","core":1,"price":3250},"3158":{"id":3158,"name":"明朗之靴","key":"item3158","price":900},"3161":{"id":3161,"name":"朔极之矛","key":"item3161","core":1,"price":3100},"3165":{"id":3165,"name":"莫雷洛秘典","key":"item3165","core":1,"price":2850},"3168":{"id":3168,"name":"不朽之路","key":"item3168","price":1100},"3170":{"id":3170,"name":"迅速进军","key":"item3170","price":1000},"3171":{"id":3171,"name":"猩红明朗","key":"item3171","price":900},"3172":{"id":3172,"name":"炮铜胫甲","key":"item3172","price":1100},"3173":{"id":3173,"name":"带链碾碎者","key":"item3173","price":1250},"3174":{"id":3174,"name":"装甲战靴","key":"item3174","price":1200},"3175":{"id":3175,"name":"灵能使之靴","key":"item3175","price":1100},"3176":{"id":3176,"name":"永远前进","key":"item3176","price":900},"3177":{"id":3177,"name":"守护者之刃","key":"item3177","price":950},"3179":{"id":3179,"name":"黯影阔剑","key":"item3179","core":1,"price":2800},"3181":{"id":3181,"name":"破舰者","key":"item3181","core":1,"price":3000},"3184":{"id":3184,"name":"守护者战锤","key":"item3184","price":950},"3190":{"id":3190,"name":"钢铁烈阳之匣","key":"item3190","core":1,"price":2200},"3193":{"id":3193,"name":"石像鬼石板甲","key":"item3193","core":1,"price":3150},"3211":{"id":3211,"name":"幽魂斗篷","key":"item3211","price":1250},"3222":{"id":3222,"name":"米凯尔的祝福","key":"item3222","core":1,"price":2300},"3302":{"id":3302,"name":"界弓","key":"item3302","core":1,"price":3000},"3330":{"id":3330,"name":"草间人","key":"item3330"},"3340":{"id":3340,"name":"侦察守卫","key":"item3340"},"3348":{"id":3348,"name":"奥术探测器","key":"item3348"},"3349":{"id":3349,"name":"透光奇点","key":"item3349"},"3363":{"id":3363,"name":"远见改造","key":"item3363"},"3364":{"id":3364,"name":"神谕透镜","key":"item3364"},"3398":{"id":3398,"name":"小型派对礼品","key":"item3398"},"3399":{"id":3399,"name":"派对礼品","key":"item3399"},"3400":{"id":3400,"name":"你也有份","key":"item3400"},"3430":{"id":3430,"name":"毁坏仪式","key":"item3430","core":1,"price":2500},"3504":{"id":3504,"name":"炽热香炉","key":"item3504","core":1,"price":2200},"3508":{"id":3508,"name":"夺萃之镰","key":"item3508","core":1,"price":3050},"3513":{"id":3513,"name":"先锋之眼","key":"item3513"},"3599":{"id":3599,"name":"卡莉丝塔的黑色长矛","key":"item3599"},"3600":{"id":3600,"name":"卡莉丝塔的黑色长矛","key":"item3600"},"3742":{"id":3742,"name":"亡者的板甲","key":"item3742","core":1,"price":2900},"3748":{"id":3748,"name":"巨型九头蛇","key":"item3748","core":1,"price":3300},"3801":{"id":3801,"name":"晶体护腕","key":"item3801","price":800},"3802":{"id":3802,"name":"遗失的章节","key":"item3802","price":1200},"3803":{"id":3803,"name":"万世催化石","key":"item3803","price":1300},"3814":{"id":3814,"name":"夜之锋刃","key":"item3814","core":1,"price":3000},"3850":{"id":3850,"name":"窃法之刃","key":"item3850","price":400},"3851":{"id":3851,"name":"冰霜之牙","key":"item3851","price":400},"3853":{"id":3853,"name":"极冰碎片","key":"item3853","core":1,"price":400},"3854":{"id":3854,"name":"钢铁护肩","key":"item3854","price":400},"3855":{"id":3855,"name":"符钢肩甲","key":"item3855","price":400},"3857":{"id":3857,"name":"白岩肩铠","key":"item3857","core":1,"price":400},"3858":{"id":3858,"name":"圣物之盾","key":"item3858","price":400},"3859":{"id":3859,"name":"巨神峰圆盾","key":"item3859","price":400},"3860":{"id":3860,"name":"山脉壁垒","key":"item3860","core":1,"price":400},"3862":{"id":3862,"name":"幽魂镰刀","key":"item3862","price":400},"3863":{"id":3863,"name":"鬼影新月","key":"item3863","price":400},"3864":{"id":3864,"name":"黑雾巨镰","key":"item3864","core":1,"price":400},"3865":{"id":3865,"name":"云游图鉴","key":"item3865","price":400},"3866":{"id":3866,"name":"符文罗盘","key":"item3866","price":400},"3867":{"id":3867,"name":"异世珍藏","key":"item3867","price":400},"3869":{"id":3869,"name":"星界据守","key":"item3869","core":1,"price":400},"3870":{"id":3870,"name":"圆梦使者","key":"item3870","core":1,"price":400},"3871":{"id":3871,"name":"扎兹沙克的溃口","key":"item3871","core":1,"price":400},"3876":{"id":3876,"name":"摩天雪橇","key":"item3876","core":1,"price":400},"3877":{"id":3877,"name":"血鸣","key":"item3877","core":1,"price":400},"3901":{"id":3901,"name":"<rarityLegendary>随意开火</rarityLegendary><br><subtitleLeft><silver>500银蛇币</silver></subtitleLeft>","key":"item3901"},"3902":{"id":3902,"name":"<rarityLegendary>死亡之女</rarityLegendary><br><subtitleLeft><silver>500银蛇币</silver></subtitleLeft>","key":"item3902"},"3903":{"id":3903,"name":"<rarityLegendary>鼓舞士气</rarityLegendary><br><subtitleLeft><silver>500银蛇币</silver></subtitleLeft>","key":"item3903"},"3916":{"id":3916,"name":"湮灭宝珠","key":"item3916","price":800},"4003":{"id":4003,"name":"救生索","key":"item4003","price":1600},"4004":{"id":4004,"name":"幽魂弯刀","key":"item4004","core":1,"price":2800},"4005":{"id":4005,"name":"帝国指令","key":"item4005","core":1,"price":2400},"4010":{"id":4010,"name":"放血者的诅咒","key":"item4010","core":1,"price":2500},"4011":{"id":4011,"name":"花晓之剑","key":"item4011","core":1,"price":2500},"4012":{"id":4012,"name":"食罪者","key":"item4012","core":1,"price":3000},"4013":{"id":4013,"name":"闪电穗带","key":"item4013","core":1,"price":3000},"4014":{"id":4014,"name":"冰霜之锤","key":"item4014","core":1,"price":3000},"4015":{"id":4015,"name":"困惑","key":"item4015","core":1,"price":2500},"4016":{"id":4016,"name":"无言承诺","key":"item4016","core":1,"price":2500},"4017":{"id":4017,"name":"恶火小斧","key":"item4017","core":1,"price":2500},"4401":{"id":4401,"name":"自然之力","key":"item4401","core":1,"price":2800},"4402":{"id":4402,"name":"激发之匣","key":"item4402","core":1,"price":2950},"4403":{"id":4403,"name":"金铲铲","key":"item4403","core":1,"price":7187},"4628":{"id":4628,"name":"视界专注","key":"item4628","core":1,"price":2700},"4629":{"id":4629,"name":"星界驱驰","key":"item4629","core":1,"price":3000},"4630":{"id":4630,"name":"枯萎珠宝","key":"item4630","price":1100},"4632":{"id":4632,"name":"翠绿屏障","key":"item4632","price":1600},"4633":{"id":4633,"name":"裂隙制造者","key":"item4633","core":1,"price":3100},"4635":{"id":4635,"name":"榨血睥睨","key":"item4635","price":1265},"4636":{"id":4636,"name":"暗夜收割者","key":"item4636","core":1,"price":2765},"4637":{"id":4637,"name":"恶魔之拥","key":"item4637","core":1,"price":3000},"4638":{"id":4638,"name":"戒备眼石","key":"item4638","price":1100},"4641":{"id":4641,"name":"萌动眼石","key":"item4641","price":350},"4642":{"id":4642,"name":"班德尔玻璃镜","key":"item4642","price":900},"4643":{"id":4643,"name":"警觉眼石","key":"item4643","price":2300},"4644":{"id":4644,"name":"破碎王后之冕","key":"item4644","core":1,"price":2865},"4645":{"id":4645,"name":"影焰","key":"item4645","core":1,"price":3200},"4646":{"id":4646,"name":"风暴狂涌","key":"item4646","core":1,"price":2800},"6029":{"id":6029,"name":"铁刺鞭","key":"item6029","price":1100},"6032":{"id":6032,"name":"属性加成","key":"item6032","price":750},"6035":{"id":6035,"name":"密银黎明","key":"item6035","core":1,"price":3000},"6333":{"id":6333,"name":"死亡之舞","key":"item6333","core":1,"price":3300},"6609":{"id":6609,"name":"炼金朋克链锯剑","key":"item6609","core":1,"price":3000},"6610":{"id":6610,"name":"焚天","key":"item6610","core":1,"price":3100},"6616":{"id":6616,"name":"流水法杖","key":"item6616","core":1,"price":2250},"6617":{"id":6617,"name":"月石再生器","key":"item6617","core":1,"price":2200},"6620":{"id":6620,"name":"海力亚的回响","key":"item6620","core":1,"price":2200},"6621":{"id":6621,"name":"黎明核心","key":"item6621","core":1,"price":2500},"6630":{"id":6630,"name":"渴血战斧","key":"item6630","core":1,"price":3200},"6631":{"id":6631,"name":"挺进破坏者","key":"item6631","core":1,"price":3300},"6632":{"id":6632,"name":"神圣分离者","key":"item6632","core":1,"price":3450},"6653":{"id":6653,"name":"兰德里的折磨","key":"item6653","core":1,"price":3000},"6655":{"id":6655,"name":"卢登的回声","key":"item6655","core":1,"price":2750},"6656":{"id":6656,"name":"永霜","key":"item6656","core":1,"price":2865},"6657":{"id":6657,"name":"时光之杖","key":"item6657","core":1,"price":2600},"6660":{"id":6660,"name":"斑比的熔渣","key":"item6660","price":900},"6662":{"id":6662,"name":"冰脉护手","key":"item6662","core":1,"price":2900},"6664":{"id":6664,"name":"璀璨回响","key":"item6664","core":1,"price":2800},"6665":{"id":6665,"name":"千变者贾修","key":"item6665","core":1,"price":3200},"6667":{"id":6667,"name":"辉耀美德","key":"item6667","core":1,"price":2600},"6670":{"id":6670,"name":"正午箭袋","key":"item6670","price":1300},"6671":{"id":6671,"name":"狂风之力","key":"item6671","core":1,"price":3500},"6672":{"id":6672,"name":"海妖杀手","key":"item6672","core":1,"price":3000},"6673":{"id":6673,"name":"不朽盾弓","key":"item6673","core":1,"price":3000},"6675":{"id":6675,"name":"纳沃利烁刃","key":"item6675","core":1,"price":2650},"6676":{"id":6676,"name":"收集者","key":"item6676","core":1,"price":3000},"6677":{"id":6677,"name":"狂怒小刀","key":"item6677","price":1100},"6690":{"id":6690,"name":"剑翎","key":"item6690","price":775},"6691":{"id":6691,"name":"德拉克萨的暮刃","key":"item6691","core":1,"price":2950},"6692":{"id":6692,"name":"星蚀","key":"item6692","core":1,"price":2900},"6693":{"id":6693,"name":"暗行者之爪","key":"item6693","core":1,"price":2850},"6694":{"id":6694,"name":"赛瑞尔达的怨恨","key":"item6694","core":1,"price":3000},"6695":{"id":6695,"name":"巨蛇之牙","key":"item6695","core":1,"price":2500},"6696":{"id":6696,"name":"公理圆弧","key":"item6696","core":1,"price":2750},"6697":{"id":6697,"name":"狂妄","key":"item6697","core":1,"price":2800},"6698":{"id":6698,"name":"亵渎九头蛇","key":"item6698","core":1,"price":2850},"6699":{"id":6699,"name":"电震涡流剑","key":"item6699","core":1,"price":3000},"6700":{"id":6700,"name":"拉阔尔之盾","key":"item6700","core":1,"price":2675},"6701":{"id":6701,"name":"禁忌时机","key":"item6701","core":1,"price":2700},"6702":{"id":6702,"name":"侦察前方","key":"item6702"},"7050":{"id":7050,"name":"普朗克 占位","key":"item7050"},"8001":{"id":8001,"name":"厌恨锁链","key":"item8001","core":1,"price":2500},"8010":{"id":8010,"name":"放血者的诅咒","key":"item8010","core":1,"price":2900},"8020":{"id":8020,"name":"深渊面具","key":"item8020","core":1,"price":2650},"9168":{"id":9168,"name":"锁定的武器栏位","key":"item9168"},"9171":{"id":9171,"name":"旋风切割器","key":"item9171"},"9172":{"id":9172,"name":"悠米无人机","key":"item9172"},"9173":{"id":9173,"name":"耀光力场","key":"item9173"},"9174":{"id":9174,"name":"斯塔缇克之剑","key":"item9174"},"9175":{"id":9175,"name":"雌狮之怨","key":"item9175"},"9176":{"id":9176,"name":"机关兔兔枪","key":"item9176"},"9177":{"id":9177,"name":"炽烈短弓","key":"item9177"},"9178":{"id":9178,"name":"歼灭者","key":"item9178"},"9179":{"id":9179,"name":"战兔十字弩","key":"item9179"},"9180":{"id":9180,"name":"UwU魔爆炮","key":"item9180"},"9181":{"id":9181,"name":"漩涡手套","key":"item9181"},"9183":{"id":9183,"name":"回旋刃","key":"item9183"},"9184":{"id":9184,"name":"战兔巨爆","key":"item9184"},"9185":{"id":9185,"name":"反鲨海弹","key":"item9185"},"9187":{"id":9187,"name":"提伯斯标准版","key":"item9187"},"9188":{"id":9188,"name":"幻灵地雷","key":"item9188"},"9189":{"id":9189,"name":"最终都市列车","key":"item9189"},"9190":{"id":9190,"name":"回响蝠刃","key":"item9190"},"9192":{"id":9192,"name":"爪爪投毒器","key":"item9192"},"9193":{"id":9193,"name":"冰爆护甲","key":"item9193"},"9271":{"id":9271,"name":"不息气旋","key":"item9271"},"9272":{"id":9272,"name":"悠米无人机_最终版_最终最终版","key":"item9272"},"9273":{"id":9273,"name":"爆破之拥","key":"item9273"},"9274":{"id":9274,"name":"普朗比斯电雕机","key":"item9274"},"9275":{"id":9275,"name":"包覆之光","key":"item9275"},"9276":{"id":9276,"name":"双重兔兔弹幕","key":"item9276"},"9277":{"id":9277,"name":"进化余烬射击","key":"item9277"},"9278":{"id":9278,"name":"幻灵启示录","key":"item9278"},"9279":{"id":9279,"name":"战兔至尊弩炮","key":"item9279"},"9280":{"id":9280,"name":"OwO魔爆炮","key":"item9280"},"9281":{"id":9281,"name":"风暴护手","key":"item9281"},"9283":{"id":9283,"name":"四重回旋刃","key":"item9283"},"9284":{"id":9284,"name":"疾速兔降","key":"item9284"},"9285":{"id":9285,"name":"不休踩弹","key":"item9285"},"9287":{"id":9287,"name":"提伯斯（顶配版）","key":"item9287"},"9288":{"id":9288,"name":"金克丝三连炸","key":"item9288"},"9289":{"id":9289,"name":"最终都市特快","key":"item9289"},"9290":{"id":9290,"name":"薇恩的炫彩刃","key":"item9290"},"9292":{"id":9292,"name":"熊掌化学喷雾器","key":"item9292"},"9293":{"id":9293,"name":"深度冻结","key":"item9293"},"9300":{"id":9300,"name":"喵喵枪","key":"item9300"},"9301":{"id":9301,"name":"盾牌猛击","key":"item9301"},"9302":{"id":9302,"name":"声波","key":"item9302"},"9303":{"id":9303,"name":"木枷挥击","key":"item9303"},"9304":{"id":9304,"name":"斩钢闪","key":"item9304"},"9305":{"id":9305,"name":"触手重击","key":"item9305"},"9306":{"id":9306,"name":"带翼羽刃","key":"item9306"},"9307":{"id":9307,"name":"附灵飞弹","key":"item9307"},"9308":{"id":9308,"name":"兔子跳","key":"item9308"},"9400":{"id":9400,"name":"战猫弹幕","key":"item9400"},"9401":{"id":9401,"name":"雄狮之光","key":"item9401"},"9402":{"id":9402,"name":"幻灵回响","key":"item9402"},"9403":{"id":9403,"name":"无情砍削","key":"item9403"},"9404":{"id":9404,"name":"漂泊风暴","key":"item9404"},"9405":{"id":9405,"name":"巨熊重击","key":"item9405"},"9406":{"id":9406,"name":"爱意飞射","key":"item9406"},"9407":{"id":9407,"name":"跳跃灵体","key":"item9407"},"9408":{"id":9408,"name":"胡萝卜撞击","key":"item9408"},"123430":{"id":123430,"name":"毁坏仪式","key":"item123430","core":1,"price":3000},"124011":{"id":124011,"name":"花晓之剑","key":"item124011","core":1,"price":2350},"126697":{"id":126697,"name":"狂妄","key":"item126697","core":1,"price":2950},"220000":{"id":220000,"name":"属性加成","key":"item220000","price":750},"220001":{"id":220001,"name":"传说级战士装备","key":"item220001","price":2250},"220002":{"id":220002,"name":"传说级射手装备","key":"item220002","price":2250},"220003":{"id":220003,"name":"传说级刺客装备","key":"item220003","price":2250},"220004":{"id":220004,"name":"传说级法师装备","key":"item220004","price":2250},"220005":{"id":220005,"name":"传说级坦克装备","key":"item220005","price":2250},"220006":{"id":220006,"name":"传说级辅助装备","key":"item220006","price":2250},"220007":{"id":220007,"name":"棱彩装备","key":"item220007","price":4000},"220008":{"id":220008,"name":"锻造器兑换券","key":"item220008","price":750},"220009":{"id":220009,"name":"黄金阶属性锻造器兑换券","key":"item220009","price":750},"220010":{"id":220010,"name":"棱彩阶属性锻造器兑换券","key":"item220010","price":750},"220011":{"id":220011,"name":"勇敢举动兑换券","key":"item220011","price":750},"220012":{"id":220012,"name":"碎片之刃","key":"item220012","core":1,"price":2500},"220013":{"id":220013,"name":"魄罗佳肴","key":"item220013"},"221011":{"id":221011,"name":"巨人腰带","key":"item221011","price":500},"221026":{"id":221026,"name":"爆裂魔杖","key":"item221026","price":500},"221031":{"id":221031,"name":"锁子甲","key":"item221031","price":500},"221038":{"id":221038,"name":"暴风之剑","key":"item221038","price":1300},"221043":{"id":221043,"name":"反曲之弓","key":"item221043","price":500},"221053":{"id":221053,"name":"吸血鬼节杖","key":"item221053","price":500},"221057":{"id":221057,"name":"负极斗篷","key":"item221057","price":450},"221058":{"id":221058,"name":"无用大棒","key":"item221058","price":500},"222022":{"id":222022,"name":"荧尘","key":"item222022","price":250},"222051":{"id":222051,"name":"守护者号角","key":"item222051","price":500},"222065":{"id":222065,"name":"舒瑞娅的战歌","key":"item222065","core":1,"price":2500},"222141":{"id":222141,"name":"帽子饮品","key":"item222141","price":500},"222502":{"id":222502,"name":"无终恨意","key":"item222502","core":1,"price":2500},"222503":{"id":222503,"name":"黯炎火炬","key":"item222503","core":1,"price":2500},"222504":{"id":222504,"name":"败魔","key":"item222504","core":1,"price":2500},"222510":{"id":222510,"name":"黄昏与黎明","key":"item222510","core":1,"price":2500},"222512":{"id":222512,"name":"猎魔人弩箭","key":"item222512","core":1,"price":2500},"222517":{"id":222517,"name":"无穷饥渴","key":"item222517","core":1,"price":2500},"222522":{"id":222522,"name":"实现器","key":"item222522","core":1,"price":2500},"222523":{"id":222523,"name":"海克斯镜片 C44","key":"item222523","core":1,"price":2500},"222524":{"id":222524,"name":"班德尔音管","key":"item222524","core":1,"price":2500},"222525":{"id":222525,"name":"原生质护带","key":"item222525","core":1,"price":2500},"222526":{"id":222526,"name":"耳语头环","key":"item222526","core":1,"price":2500},"222530":{"id":222530,"name":"歌之权冠","key":"item222530","core":1,"price":2500},"223001":{"id":223001,"name":"薄暮法袍","key":"item223001","core":1,"price":2500},"223002":{"id":223002,"name":"引路者","key":"item223002","core":1,"price":2500},"223003":{"id":223003,"name":"大天使之杖","key":"item223003","core":1,"price":2500},"223004":{"id":223004,"name":"魔宗","key":"item223004","core":1,"price":2500},"223005":{"id":223005,"name":"鬼蟹","key":"item223005","price":500},"223006":{"id":223006,"name":"狂战士胫甲","key":"item223006","price":500},"223008":{"id":223008,"name":"暴食胫甲","key":"item223008","price":500},"223009":{"id":223009,"name":"轻灵之靴","key":"item223009","price":500},"223011":{"id":223011,"name":"炼金科技纯化器","key":"item223011","core":1,"price":1900},"223020":{"id":223020,"name":"法师之靴","key":"item223020","price":500},"223026":{"id":223026,"name":"守护天使","key":"item223026","core":1,"price":2500},"223031":{"id":223031,"name":"无尽之刃","key":"item223031","core":1,"price":2500},"223032":{"id":223032,"name":"育恩塔尔荒野箭","key":"item223032","core":1,"price":2500},"223033":{"id":223033,"name":"凡性的提醒","key":"item223033","core":1,"price":2500},"223036":{"id":223036,"name":"多米尼克领主的致意","key":"item223036","core":1,"price":2500},"223039":{"id":223039,"name":"阿塔玛的清算","key":"item223039","core":1,"price":2500},"223040":{"id":223040,"name":"炽天使之拥","key":"item223040","core":1,"price":2500},"223042":{"id":223042,"name":"魔切","key":"item223042","core":1,"price":2500},"223046":{"id":223046,"name":"幻影之舞","key":"item223046","core":1,"price":2500},"223047":{"id":223047,"name":"铁板靴","key":"item223047","price":500},"223050":{"id":223050,"name":"基克的聚合","key":"item223050","core":1,"price":2500},"223053":{"id":223053,"name":"斯特拉克的挑战护手","key":"item223053","core":1,"price":2500},"223057":{"id":223057,"name":"耀光","key":"item223057","price":2500},"223065":{"id":223065,"name":"振奋盔甲","key":"item223065","core":1,"price":2500},"223067":{"id":223067,"name":"燃烧宝石","key":"item223067","price":500},"223068":{"id":223068,"name":"日炎圣盾","key":"item223068","core":1,"price":2500},"223069":{"id":223069,"name":"虚空献祭","key":"item223069","core":1,"price":6000},"223071":{"id":223071,"name":"黑色切割者","key":"item223071","core":1,"price":2500},"223072":{"id":223072,"name":"饮血剑","key":"item223072","core":1,"price":2500},"223073":{"id":223073,"name":"海克斯注力刚壁","key":"item223073","core":1,"price":2500},"223074":{"id":223074,"name":"贪欲九头蛇","key":"item223074","core":1,"price":2500},"223075":{"id":223075,"name":"荆棘之甲","key":"item223075","core":1,"price":2500},"223078":{"id":223078,"name":"三相之力","key":"item223078","core":1,"price":2500},"223084":{"id":223084,"name":"心之钢","key":"item223084","core":1,"price":2500},"223085":{"id":223085,"name":"卢安娜的飓风","key":"item223085","core":1,"price":2500},"223087":{"id":223087,"name":"斯塔缇克电刃","key":"item223087","core":1,"price":2500},"223089":{"id":223089,"name":"灭世者的死亡之帽","key":"item223089","core":1,"price":2500},"223091":{"id":223091,"name":"智慧末刃","key":"item223091","core":1,"price":2500},"223094":{"id":223094,"name":"疾射火炮","key":"item223094","core":1,"price":2500},"223095":{"id":223095,"name":"岚切","key":"item223095","core":1,"price":2500},"223100":{"id":223100,"name":"巫妖之祸","key":"item223100","core":1,"price":2500},"223102":{"id":223102,"name":"女妖面纱","key":"item223102","core":1,"price":2500},"223105":{"id":223105,"name":"军团圣盾","key":"item223105","price":500},"223107":{"id":223107,"name":"救赎","key":"item223107","core":1,"price":2500},"223109":{"id":223109,"name":"骑士之誓","key":"item223109","core":1,"price":2500},"223110":{"id":223110,"name":"冰霜之心","key":"item223110","core":1,"price":2500},"223111":{"id":223111,"name":"水银之靴","key":"item223111","price":500},"223112":{"id":223112,"name":"守护者法球","key":"item223112","price":500},"223115":{"id":223115,"name":"纳什之牙","key":"item223115","core":1,"price":2500},"223116":{"id":223116,"name":"瑞莱的冰晶节杖","key":"item223116","core":1,"price":2500},"223118":{"id":223118,"name":"残疫","key":"item223118","core":1,"price":2500},"223119":{"id":223119,"name":"凛冬之临","key":"item223119","core":1,"price":2500},"223121":{"id":223121,"name":"末日寒冬","key":"item223121","core":1,"price":2500},"223124":{"id":223124,"name":"鬼索的狂暴之刃","key":"item223124","core":1,"price":2500},"223135":{"id":223135,"name":"虚空之杖","key":"item223135","core":1,"price":2500},"223137":{"id":223137,"name":"蜕生","key":"item223137","core":1,"price":2500},"223139":{"id":223139,"name":"水银弯刀","key":"item223139","core":1,"price":2500},"223142":{"id":223142,"name":"幽梦之灵","key":"item223142","core":1,"price":2500},"223143":{"id":223143,"name":"兰顿之兆","key":"item223143","core":1,"price":2500},"223146":{"id":223146,"name":"海克斯科技枪刃","key":"item223146","core":1,"price":2500},"223152":{"id":223152,"name":"海克斯科技火箭腰带","key":"item223152","core":1,"price":2500},"223153":{"id":223153,"name":"破败王者之刃","key":"item223153","core":1,"price":2500},"223156":{"id":223156,"name":"玛莫提乌斯之噬","key":"item223156","core":1,"price":2500},"223157":{"id":223157,"name":"中娅沙漏","key":"item223157","core":1,"price":2500},"223158":{"id":223158,"name":"明朗之靴","key":"item223158","price":500},"223161":{"id":223161,"name":"朔极之矛","key":"item223161","core":1,"price":2500},"223165":{"id":223165,"name":"莫雷洛秘典","key":"item223165","core":1,"price":2500},"223172":{"id":223172,"name":"灵风","key":"item223172","core":1,"price":2500},"223177":{"id":223177,"name":"守护者之刃","key":"item223177","price":500},"223181":{"id":223181,"name":"破舰者","key":"item223181","core":1,"price":2500},"223184":{"id":223184,"name":"守护者战锤","key":"item223184","price":500},"223185":{"id":223185,"name":"守护者短匕","key":"item223185","price":500},"223190":{"id":223190,"name":"钢铁烈阳之匣","key":"item223190","core":1,"price":2500},"223193":{"id":223193,"name":"石像鬼石板甲","key":"item223193","core":1,"price":2500},"223222":{"id":223222,"name":"米凯尔的祝福","key":"item223222","core":1,"price":2500},"223302":{"id":223302,"name":"界弓","key":"item223302","core":1,"price":2500},"223504":{"id":223504,"name":"炽热香炉","key":"item223504","core":1,"price":2500},"223508":{"id":223508,"name":"夺萃之镰","key":"item223508","core":1,"price":2500},"223742":{"id":223742,"name":"亡者的板甲","key":"item223742","core":1,"price":2500},"223748":{"id":223748,"name":"巨型九头蛇","key":"item223748","core":1,"price":2500},"223814":{"id":223814,"name":"夜之锋刃","key":"item223814","core":1,"price":2500},"224004":{"id":224004,"name":"幽魂弯刀","key":"item224004","core":1,"price":2500},"224005":{"id":224005,"name":"帝国指令","key":"item224005","core":1,"price":2500},"224401":{"id":224401,"name":"自然之力","key":"item224401","core":1,"price":2500},"224403":{"id":224403,"name":"金铲铲","key":"item224403","price":2500},"224628":{"id":224628,"name":"视界专注","key":"item224628","core":1,"price":2500},"224629":{"id":224629,"name":"星界驱驰","key":"item224629","core":1,"price":2500},"224633":{"id":224633,"name":"裂隙制造者","key":"item224633","core":1,"price":2500},"224636":{"id":224636,"name":"暗夜收割者","key":"item224636","core":1,"price":2500},"224637":{"id":224637,"name":"恶魔之拥","key":"item224637","core":1,"price":2500},"224644":{"id":224644,"name":"破碎王后之冕","key":"item224644","core":1,"price":2500},"224645":{"id":224645,"name":"影焰","key":"item224645","core":1,"price":2500},"224646":{"id":224646,"name":"风暴狂涌","key":"item224646","core":1,"price":2500},"226035":{"id":226035,"name":"密银黎明","key":"item226035","core":1,"price":2500},"226333":{"id":226333,"name":"死亡之舞","key":"item226333","core":1,"price":2500},"226609":{"id":226609,"name":"炼金朋克链锯剑","key":"item226609","core":1,"price":2500},"226610":{"id":226610,"name":"焚天","key":"item226610","core":1,"price":2500},"226616":{"id":226616,"name":"流水法杖","key":"item226616","core":1,"price":2500},"226617":{"id":226617,"name":"月石再生器","key":"item226617","core":1,"price":2500},"226620":{"id":226620,"name":"海力亚的回响","key":"item226620","core":1,"price":2500},"226621":{"id":226621,"name":"黎明核心","key":"item226621","core":1,"price":2500},"226630":{"id":226630,"name":"渴血战斧","key":"item226630","core":1,"price":2750},"226631":{"id":226631,"name":"挺进破坏者","key":"item226631","core":1,"price":2500},"226632":{"id":226632,"name":"神圣分离者","key":"item226632","core":1,"price":2500},"226653":{"id":226653,"name":"兰德里的苦楚","key":"item226653","core":1,"price":2500},"226655":{"id":226655,"name":"卢登的回声","key":"item226655","core":1,"price":2500},"226656":{"id":226656,"name":"永霜","key":"item226656","core":1,"price":2500},"226657":{"id":226657,"name":"时光之杖","key":"item226657","core":1,"price":2500},"226660":{"id":226660,"name":"Item_226660_Name","key":"item226660"},"226662":{"id":226662,"name":"冰脉护手","key":"item226662","core":1,"price":2500},"226664":{"id":226664,"name":"璀璨回响","key":"item226664","core":1,"price":2500},"226665":{"id":226665,"name":"千变者贾修","key":"item226665","core":1,"price":2500},"226667":{"id":226667,"name":"辉耀美德","key":"item226667","core":1,"price":2500},"226668":{"id":226668,"name":"终极九头蛇","key":"item226668","core":1,"price":6000},"226671":{"id":226671,"name":"狂风之力","key":"item226671","core":1,"price":2500},"226672":{"id":226672,"name":"海妖杀手","key":"item226672","core":1,"price":2500},"226673":{"id":226673,"name":"不朽盾弓","key":"item226673","core":1,"price":2500},"226675":{"id":226675,"name":"纳沃利烁刃","key":"item226675","core":1,"price":2500},"226676":{"id":226676,"name":"收集者","key":"item226676","core":1,"price":2500},"226691":{"id":226691,"name":"德拉克萨的暮刃","key":"item226691","core":1,"price":2500},"226692":{"id":226692,"name":"星蚀","key":"item226692","core":1,"price":2500},"226693":{"id":226693,"name":"暗行者之爪","key":"item226693","core":1,"price":2750},"226694":{"id":226694,"name":"赛瑞尔达的怨恨","key":"item226694","core":1,"price":2500},"226695":{"id":226695,"name":"巨蛇之牙","key":"item226695","core":1,"price":2500},"226696":{"id":226696,"name":"公理圆弧","key":"item226696","core":1,"price":2500},"226697":{"id":226697,"name":"狂妄","key":"item226697","core":1,"price":2500},"226698":{"id":226698,"name":"亵渎九头蛇","key":"item226698","core":1,"price":2500},"226699":{"id":226699,"name":"电震涡流剑","key":"item226699","core":1,"price":2500},"226701":{"id":226701,"name":"禁忌时机","key":"item226701","core":1,"price":2500},"228001":{"id":228001,"name":"厌恨锁链","key":"item228001","core":1,"price":2500},"228002":{"id":228002,"name":"沃格勒特的巫师帽","key":"item228002","core":1,"price":6000},"228003":{"id":228003,"name":"死亡之刃","key":"item228003","core":1,"price":9000},"228004":{"id":228004,"name":"适应性头盔","key":"item228004","core":1,"price":6000},"228005":{"id":228005,"name":"黑曜切割者","key":"item228005","core":1,"price":3000},"228006":{"id":228006,"name":"血色之刃","key":"item228006","core":1,"price":3000},"228008":{"id":228008,"name":"符文阔剑","key":"item228008","core":1,"price":9000},"228009":{"id":228009,"name":"多功能工具","key":"item228009","price":2500},"228020":{"id":228020,"name":"深渊面具","key":"item228020","core":1,"price":2500},"322065":{"id":322065,"name":"舒瑞娅的战歌","key":"item322065","core":1,"price":2600},"322526":{"id":322526,"name":"耳语头环","key":"item322526","core":1,"price":2250},"322530":{"id":322530,"name":"歌之权冠","key":"item322530","core":1,"price":2250},"323002":{"id":323002,"name":"引路者","key":"item323002","core":1,"price":2600},"323003":{"id":323003,"name":"大天使之杖","key":"item323003","core":1,"price":2900},"323004":{"id":323004,"name":"魔宗","key":"item323004","core":1,"price":2900},"323040":{"id":323040,"name":"炽天使之拥","key":"item323040","core":1,"price":2900},"323042":{"id":323042,"name":"魔切","key":"item323042","core":1,"price":2900},"323050":{"id":323050,"name":"基克的聚合","key":"item323050","core":1,"price":2300},"323070":{"id":323070,"name":"女神之泪","key":"item323070","price":400},"323075":{"id":323075,"name":"荆棘之甲","key":"item323075","core":1,"price":2650},"323107":{"id":323107,"name":"救赎","key":"item323107","core":1,"price":2800},"323109":{"id":323109,"name":"骑士之誓","key":"item323109","core":1,"price":2900},"323110":{"id":323110,"name":"冰霜之心","key":"item323110","core":1,"price":2700},"323119":{"id":323119,"name":"凛冬之临","key":"item323119","core":1,"price":2400},"323121":{"id":323121,"name":"末日寒冬","key":"item323121","core":1,"price":2400},"323190":{"id":323190,"name":"钢铁烈阳之匣","key":"item323190","core":1,"price":2600},"323222":{"id":323222,"name":"米凯尔的祝福","key":"item323222","core":1,"price":2800},"323504":{"id":323504,"name":"炽热香炉","key":"item323504","core":1,"price":2600},"324005":{"id":324005,"name":"帝国指令","key":"item324005","core":1,"price":2400},"326616":{"id":326616,"name":"流水法杖","key":"item326616","core":1,"price":2600},"326617":{"id":326617,"name":"月石再生器","key":"item326617","core":1,"price":2900},"326620":{"id":326620,"name":"海力亚的回响","key":"item326620","core":1,"price":2600},"326621":{"id":326621,"name":"黎明核心","key":"item326621","core":1,"price":2900},"326657":{"id":326657,"name":"时光之杖","key":"item326657","core":1,"price":2600},"328020":{"id":328020,"name":"深渊面具","key":"item328020","core":1,"price":2850},"443054":{"id":443054,"name":"暗钢利爪","key":"item443054","core":1,"price":2750},"443055":{"id":443055,"name":"爆鸣","key":"item443055","core":1,"price":2750},"443056":{"id":443056,"name":"魔王之冕","key":"item443056","core":1,"price":2750},"443058":{"id":443058,"name":"熔石之盾","key":"item443058","core":1,"price":2750},"443059":{"id":443059,"name":"星夜斗篷","key":"item443059","core":1,"price":2750},"443060":{"id":443060,"name":"神圣之剑","key":"item443060","core":1,"price":2750},"443061":{"id":443061,"name":"熵之力","key":"item443061","core":1,"price":2750},"443062":{"id":443062,"name":"血色赠礼","key":"item443062","core":1,"price":2750},"443063":{"id":443063,"name":"艾莉莎的奇迹","key":"item443063","core":1,"price":2750},"443064":{"id":443064,"name":"飞升护符","key":"item443064","core":1,"price":2750},"443069":{"id":443069,"name":"断筋者","key":"item443069","core":1,"price":2750},"443079":{"id":443079,"name":"涡轮炼金罐","key":"item443079","core":1,"price":2750},"443080":{"id":443080,"name":"双生面具","key":"item443080","core":1,"price":2750},"443081":{"id":443081,"name":"海克斯弹丸配枪","key":"item443081","core":1,"price":2750},"443083":{"id":443083,"name":"狂徒铠甲","key":"item443083","core":1,"price":2750},"443090":{"id":443090,"name":"收割者的过路费","key":"item443090","core":1,"price":2750},"443193":{"id":443193,"name":"石像鬼石板甲","key":"item443193","core":1,"price":2750},"444636":{"id":444636,"name":"暗夜收割者","key":"item444636","core":1,"price":2750},"444637":{"id":444637,"name":"恶魔之拥","key":"item444637","core":1,"price":2750},"444644":{"id":444644,"name":"破碎王后之冕","key":"item444644","core":1,"price":2750},"446632":{"id":446632,"name":"神圣分离者","key":"item446632","core":1,"price":2750},"446656":{"id":446656,"name":"永霜","key":"item446656","core":1,"price":2750},"446667":{"id":446667,"name":"辉耀美德","key":"item446667","core":1,"price":2750},"446671":{"id":446671,"name":"狂风之力","key":"item446671","core":1,"price":2750},"446691":{"id":446691,"name":"德拉克萨的暮刃","key":"item446691","core":1,"price":2750},"446693":{"id":446693,"name":"暗行者之爪","key":"item446693","core":1,"price":1000},"447100":{"id":447100,"name":"幻境之刃","key":"item447100","core":1,"price":2750},"447101":{"id":447101,"name":"投机者之刃","key":"item447101","core":1,"price":2750},"447102":{"id":447102,"name":"实界裂缝","key":"item447102","core":1,"price":2750},"447103":{"id":447103,"name":"血术师之盔","key":"item447103","core":1,"price":2750},"447104":{"id":447104,"name":"激发之匣","key":"item447104","core":1,"price":2750},"447105":{"id":447105,"name":"至高天诺言","key":"item447105","core":1,"price":2750},"447106":{"id":447106,"name":"龙心","key":"item447106","core":1,"price":2750},"447107":{"id":447107,"name":"斩首者","key":"item447107","core":1,"price":2750},"447108":{"id":447108,"name":"符文雕刻者","key":"item447108","core":1,"price":2750},"447109":{"id":447109,"name":"残忍","key":"item447109","core":1,"price":2750},"447110":{"id":447110,"name":"月华咒刃","key":"item447110","core":1,"price":2750},"447111":{"id":447111,"name":"霸王血铠","key":"item447111","core":1,"price":2500},"447112":{"id":447112,"name":"食肉斧剑","key":"item447112","core":1,"price":2750},"447113":{"id":447113,"name":"爆炸之球","key":"item447113","core":1,"price":2750},"447114":{"id":447114,"name":"混响之刃","key":"item447114","core":1,"price":2750},"447115":{"id":447115,"name":"弑王","key":"item447115","core":1,"price":2750},"447116":{"id":447116,"name":"均衡十手","key":"item447116","core":1,"price":2750},"447118":{"id":447118,"name":"炎术师的披风","key":"item447118","core":1,"price":2750},"447119":{"id":447119,"name":"闪电杖","key":"item447119","core":1,"price":2750},"447120":{"id":447120,"name":"钻头长矛","key":"item447120","core":1,"price":2750},"447121":{"id":447121,"name":"暮色之锋","key":"item447121","core":1,"price":2750},"447122":{"id":447122,"name":"黑洞护手","key":"item447122","core":1,"price":2750},"447123":{"id":447123,"name":"傀儡操纵器","key":"item447123","core":1,"price":2750},"663039":{"id":663039,"name":"阿塔玛的清算","key":"item663039","core":1,"price":2500},"663056":{"id":663056,"name":"魔王之冕","key":"item663056","core":1,"price":2500},"663058":{"id":663058,"name":"熔石之盾","key":"item663058","core":1,"price":2500},"663059":{"id":663059,"name":"星夜斗篷","key":"item663059","core":1,"price":2500},"663060":{"id":663060,"name":"神圣之剑","key":"item663060","core":1,"price":2500},"663064":{"id":663064,"name":"维迦的飞升护符","key":"item663064","core":1,"price":900},"663146":{"id":663146,"name":"海克斯科技枪刃","key":"item663146","core":1,"price":2500},"663172":{"id":663172,"name":"灵风","key":"item663172","core":1,"price":2500},"663193":{"id":663193,"name":"石像鬼石板甲","key":"item663193","core":1,"price":2500},"664011":{"id":664011,"name":"花晓之剑","key":"item664011","core":1,"price":2500},"664403":{"id":664403,"name":"金铲铲","key":"item664403","core":1,"price":2500},"664644":{"id":664644,"name":"破碎王后之冕","key":"item664644","core":1,"price":2500},"667101":{"id":667101,"name":"投机者之刃","key":"item667101","core":1,"price":2500},"667109":{"id":667109,"name":"残忍","key":"item667109","core":1,"price":2500},"667112":{"id":667112,"name":"食肉斧剑","key":"item667112","core":1,"price":2500},"667666":{"id":667666,"name":"收集者","key":"item667666","core":1,"price":3000},"771001":{"id":771001,"name":"速度之靴","key":"item771001","price":325},"771004":{"id":771004,"name":"仙女护符","key":"item771004","price":180},"771006":{"id":771006,"name":"治疗宝珠","key":"item771006","price":180},"771011":{"id":771011,"name":"巨人腰带","key":"item771011","price":1000},"771018":{"id":771018,"name":"灵巧披风","key":"item771018","price":730},"771026":{"id":771026,"name":"爆裂魔杖","key":"item771026","price":860},"771027":{"id":771027,"name":"蓝水晶","key":"item771027","price":400},"771028":{"id":771028,"name":"红水晶","key":"item771028","price":475},"771029":{"id":771029,"name":"布甲","key":"item771029","price":300},"771031":{"id":771031,"name":"锁子甲","key":"item771031","price":720},"771033":{"id":771033,"name":"抗魔斗篷","key":"item771033","price":400},"771036":{"id":771036,"name":"长剑","key":"item771036","price":400},"771037":{"id":771037,"name":"十字镐","key":"item771037","price":875},"771038":{"id":771038,"name":"暴风之剑","key":"item771038","price":1550},"771039":{"id":771039,"name":"猎人的宽刃刀","key":"item771039","price":300},"771042":{"id":771042,"name":"短剑","key":"item771042","price":400},"771043":{"id":771043,"name":"反曲之弓","key":"item771043","price":900},"771051":{"id":771051,"name":"格斗手套","key":"item771051","price":400},"771052":{"id":771052,"name":"增幅典籍","key":"item771052","price":435},"771053":{"id":771053,"name":"吸血鬼节杖","key":"item771053","price":800},"771054":{"id":771054,"name":"多兰之盾","key":"item771054","price":440},"771055":{"id":771055,"name":"多兰之刃","key":"item771055","price":475},"771056":{"id":771056,"name":"多兰之戒","key":"item771056","price":400},"771057":{"id":771057,"name":"负极斗篷","key":"item771057","price":720},"771058":{"id":771058,"name":"无用大棒","key":"item771058","price":1600},"771080":{"id":771080,"name":"精魄之石","key":"item771080","price":700},"771500":{"id":771500,"name":"穿透型子弹","key":"item771500"},"772001":{"id":772001,"name":"回城","key":"item772001","price":60},"772003":{"id":772003,"name":"生命药水","key":"item772003","price":35},"772004":{"id":772004,"name":"法力药水","key":"item772004","price":35},"772009":{"id":772009,"name":"活力夹心饼干","key":"item772009","price":35},"772037":{"id":772037,"name":"坚韧合剂","key":"item772037","price":350},"772038":{"id":772038,"name":"灵巧合剂","key":"item772038","price":250},"772039":{"id":772039,"name":"智慧合剂","key":"item772039","price":250},"772041":{"id":772041,"name":"水晶瓶","key":"item772041","price":345},"772042":{"id":772042,"name":"先知药剂","key":"item772042","price":400},"772043":{"id":772043,"name":"真视守卫","key":"item772043","price":125},"772044":{"id":772044,"name":"侦查守卫","key":"item772044","price":75},"772045":{"id":772045,"name":"洞察红宝石","key":"item772045","price":1700},"772049":{"id":772049,"name":"洞察之石","key":"item772049","price":800},"772050":{"id":772050,"name":"探索者守卫","key":"item772050","price":75},"772139":{"id":772139,"name":"AP Rune Replacer","key":"item772139"},"772140":{"id":772140,"name":"AD Rune Replacer","key":"item772140"},"773001":{"id":773001,"name":"深渊权杖","key":"item773001","core":1,"price":2560},"773003":{"id":773003,"name":"大天使之杖","key":"item773003","core":1,"price":2700},"773004":{"id":773004,"name":"魔宗","key":"item773004","core":1,"price":2100},"773005":{"id":773005,"name":"阿塔玛之戟","key":"item773005","core":1,"price":2300},"773006":{"id":773006,"name":"狂战士胫甲","key":"item773006","price":900},"773009":{"id":773009,"name":"轻灵之靴","key":"item773009","price":1000},"773010":{"id":773010,"name":"催化神石","key":"item773010","price":1200},"773020":{"id":773020,"name":"法师之靴","key":"item773020","price":1100},"773022":{"id":773022,"name":"冰霜之锤","key":"item773022","core":1,"price":3300},"773023":{"id":773023,"name":"双生暗影","key":"item773023","core":1,"price":1900},"773024":{"id":773024,"name":"冰川护甲","key":"item773024","price":1350},"773025":{"id":773025,"name":"冰脉护手","key":"item773025","core":1,"price":3250},"773026":{"id":773026,"name":"守护天使","key":"item773026","core":1,"price":2750},"773027":{"id":773027,"name":"时光之杖","key":"item773027","core":1,"price":2800},"773028":{"id":773028,"name":"和谐圣杯","key":"item773028","price":880},"773031":{"id":773031,"name":"无尽之刃","key":"item773031","core":1,"price":3800},"773035":{"id":773035,"name":"最后的轻语","key":"item773035","core":1,"price":2300},"773037":{"id":773037,"name":"御魔之器","key":"item773037","price":300},"773040":{"id":773040,"name":"炽天使之拥","key":"item773040","core":1,"price":2700},"773041":{"id":773041,"name":"梅贾的窃魂卷","key":"item773041","core":1,"price":1235},"773042":{"id":773042,"name":"魔切","key":"item773042","price":2100},"773044":{"id":773044,"name":"净蚀","key":"item773044","price":1250},"773046":{"id":773046,"name":"幻影之舞","key":"item773046","core":1,"price":2800},"773047":{"id":773047,"name":"忍者足具","key":"item773047","price":1000},"773050":{"id":773050,"name":"斯塔克的狂热","key":"item773050","core":1,"price":2550},"773052":{"id":773052,"name":"英勇纹章","key":"item773052","price":650},"773056":{"id":773056,"name":"干扰水晶","key":"item773056","core":1,"price":2835},"773057":{"id":773057,"name":"耀光","key":"item773057","price":1200},"773060":{"id":773060,"name":"号令之旗","key":"item773060","core":1,"price":2360},"773063":{"id":773063,"name":"灵魂法衣","key":"item773063","core":1,"price":2285},"773064":{"id":773064,"name":"自然之力","key":"item773064","core":1,"price":2610},"773065":{"id":773065,"name":"振奋盔甲","key":"item773065","core":1,"price":2750},"773067":{"id":773067,"name":"燃烧宝石","key":"item773067","price":850},"773068":{"id":773068,"name":"日炎斗篷","key":"item773068","core":1,"price":2650},"773069":{"id":773069,"name":"舒瑞娅的狂想曲","key":"item773069","core":1,"price":2100},"773070":{"id":773070,"name":"女神之泪","key":"item773070","price":700},"773071":{"id":773071,"name":"黑色切割者","key":"item773071","core":1,"price":3000},"773072":{"id":773072,"name":"饮血剑","key":"item773072","core":1,"price":3200},"773073":{"id":773073,"name":"日炎斗篷之堆叠","key":"item773073","core":1,"price":3000},"773074":{"id":773074,"name":"贪欲九头蛇","key":"item773074","core":1,"price":3300},"773075":{"id":773075,"name":"荆棘之甲","key":"item773075","core":1,"price":2200},"773077":{"id":773077,"name":"提亚马特","key":"item773077","price":1900},"773078":{"id":773078,"name":"三相之力","key":"item773078","core":1,"price":3628},"773082":{"id":773082,"name":"守望者铠甲","key":"item773082","price":1000},"773083":{"id":773083,"name":"狂徒铠甲","key":"item773083","core":1,"price":3000},"773084":{"id":773084,"name":"激发之匣","key":"item773084","core":1,"price":2250},"773085":{"id":773085,"name":"卢安娜的飓风","key":"item773085","core":1,"price":2400},"773086":{"id":773086,"name":"狂热","key":"item773086","price":1175},"773087":{"id":773087,"name":"斯塔缇克电刃","key":"item773087","core":1,"price":2500},"773089":{"id":773089,"name":"灭世者的死亡之帽","key":"item773089","core":1,"price":3300},"773091":{"id":773091,"name":"智慧末刃","key":"item773091","core":1,"price":2150},"773092":{"id":773092,"name":"极冰碎片","key":"item773092","core":1,"price":1600},"773093":{"id":773093,"name":"贪婪之刃","key":"item773093","price":800},"773096":{"id":773096,"name":"贤者之石","key":"item773096","price":700},"773098":{"id":773098,"name":"幸运手","key":"item773098","price":765},"773100":{"id":773100,"name":"巫妖之祸","key":"item773100","core":1,"price":3000},"773101":{"id":773101,"name":"蜂刺","key":"item773101","price":1250},"773102":{"id":773102,"name":"女妖面纱","key":"item773102","core":1,"price":2750},"773105":{"id":773105,"name":"军团圣盾","key":"item773105","price":2150},"773106":{"id":773106,"name":"麦瑞德之爪","key":"item773106","price":700},"773107":{"id":773107,"name":"符文壁垒","key":"item773107","core":1,"price":2950},"773108":{"id":773108,"name":"恶魔法典","key":"item773108","price":820},"773109":{"id":773109,"name":"麦瑞德裂血手套","key":"item773109","core":1,"price":3800},"773110":{"id":773110,"name":"冰霜之心","key":"item773110","core":1,"price":2900},"773111":{"id":773111,"name":"水银之靴","key":"item773111","price":1200},"773114":{"id":773114,"name":"腐蚀之刃","key":"item773114","core":1,"price":2035},"773115":{"id":773115,"name":"纳什之牙","key":"item773115","core":1,"price":2500},"773116":{"id":773116,"name":"瑞莱的冰晶节杖","key":"item773116","core":1,"price":2900},"773117":{"id":773117,"name":"疾行之靴","key":"item773117","price":1000},"773123":{"id":773123,"name":"死刑宣告","key":"item773123","core":1,"price":1900},"773124":{"id":773124,"name":"鬼索的狂暴之刃","key":"item773124","core":1,"price":2600},"773128":{"id":773128,"name":"冥火之拥","key":"item773128","core":1,"price":3100},"773131":{"id":773131,"name":"神圣之剑","key":"item773131","core":1,"price":2150},"773132":{"id":773132,"name":"黄金之心","key":"item773132","price":825},"773134":{"id":773134,"name":"残暴之力","key":"item773134","price":1337},"773135":{"id":773135,"name":"虚空之杖","key":"item773135","core":1,"price":2295},"773136":{"id":773136,"name":"幽魂面具","key":"item773136","price":1485},"773138":{"id":773138,"name":"利维坦之甲","key":"item773138","core":1,"price":1275},"773139":{"id":773139,"name":"水银弯刀","key":"item773139","core":1,"price":3700},"773140":{"id":773140,"name":"水银饰带","key":"item773140","price":1550},"773141":{"id":773141,"name":"神秘之剑","key":"item773141","core":1,"price":1200},"773142":{"id":773142,"name":"幽梦之灵","key":"item773142","core":1,"price":2700},"773143":{"id":773143,"name":"兰顿之兆","key":"item773143","core":1,"price":3125},"773144":{"id":773144,"name":"比尔吉沃特弯刀","key":"item773144","price":1400},"773145":{"id":773145,"name":"海克斯科技左轮枪","key":"item773145","price":1200},"773146":{"id":773146,"name":"海克斯科技枪刃","key":"item773146","core":1,"price":3400},"773151":{"id":773151,"name":"兰德里的折磨","key":"item773151","core":1,"price":2900},"773152":{"id":773152,"name":"远古意志","key":"item773152","core":1,"price":2550},"773153":{"id":773153,"name":"破败王者之刃","key":"item773153","core":1,"price":3200},"773154":{"id":773154,"name":"瑞格之灯","key":"item773154","core":1,"price":2000},"773155":{"id":773155,"name":"海克斯饮魔刀","key":"item773155","price":1350},"773156":{"id":773156,"name":"玛莫提乌斯之噬","key":"item773156","core":1,"price":3200},"773157":{"id":773157,"name":"中娅沙漏","key":"item773157","core":1,"price":3260},"773158":{"id":773158,"name":"明朗之靴","key":"item773158","price":1000},"773160":{"id":773160,"name":"烈焰之炬","key":"item773160","core":1,"price":2000},"773161":{"id":773161,"name":"月华咒刃","key":"item773161","core":1,"price":2600},"773162":{"id":773162,"name":"斗篷与短剑","key":"item773162","core":1,"price":1330},"773165":{"id":773165,"name":"莫雷洛秘典","key":"item773165","core":1,"price":2200},"773172":{"id":773172,"name":"灵风","key":"item773172","core":1,"price":2850},"773173":{"id":773173,"name":"艾莉莎的奇迹","key":"item773173","core":1,"price":1100},"773174":{"id":773174,"name":"Shushei的法力壶","key":"item773174","core":1,"price":2600},"773178":{"id":773178,"name":"离子火花","key":"item773178","core":1,"price":1950},"773190":{"id":773190,"name":"钢铁烈阳之匣","key":"item773190","core":1,"price":2225},"773191":{"id":773191,"name":"探索者的护臂","key":"item773191","price":1160},"773206":{"id":773206,"name":"破碎幽灵之精魄","key":"item773206","core":1,"price":2000},"773207":{"id":773207,"name":"远古魔像之精魄","key":"item773207","core":1,"price":2000},"773209":{"id":773209,"name":"蜥蜴长老之精魄","key":"item773209","core":1,"price":2000},"773211":{"id":773211,"name":"幽魂斗篷","key":"item773211","price":1400},"773222":{"id":773222,"name":"米凯尔的坩埚","key":"item773222","core":1,"price":2500},"773340":{"id":773340,"name":"黄色饰品","key":"item773340"},"773348":{"id":773348,"name":"红色饰品","key":"item773348"},"773504":{"id":773504,"name":"炽热香炉","key":"item773504","core":1,"price":2200},"773512":{"id":773512,"name":"兹若特传送门","key":"item773512","core":1,"price":2700},"773513":{"id":773513,"name":"海克斯核心原型","key":"item773513","price":750},"773514":{"id":773514,"name":"海克斯核心mk-1型","key":"item773514","price":1500},"773515":{"id":773515,"name":"海克斯核心mk-2型","key":"item773515","price":2250},"773516":{"id":773516,"name":"完美海克斯核心","key":"item773516","price":3000},"773517":{"id":773517,"name":"蛋酒","key":"item773517","price":35},"773518":{"id":773518,"name":"茶袋","key":"item773518","price":35},"773519":{"id":773519,"name":"玉米糖","key":"item773519","price":35},"773521":{"id":773521,"name":"生命药水","key":"item773521","price":35},"994403":{"id":994403,"name":"金铲铲","key":"item994403","core":1,"price":2500}},"augment":{"1":{"id":1,"name":"加速巫术","key":"1","tier":"棱彩"},"2":{"id":2,"name":"尖端发明家","key":"2","tier":"黄金"},"3":{"id":3,"name":"虚无强化符文","key":"3","tier":"白银"},"4":{"id":4,"name":"回归基本功","key":"4","tier":"棱彩"},"5":{"id":5,"name":"号令之旗","key":"5","tier":"黄金"},"6":{"id":6,"name":"利刃华尔兹","key":"6","tier":"棱彩"},"7":{"id":7,"name":"大力","key":"7","tier":"白银"},"8":{"id":8,"name":"雪橇战术","key":"8","tier":"白银"},"9":{"id":9,"name":"霸符兄弟","key":"9","tier":"白银"},"10":{"id":10,"name":"炮灰","key":"10","tier":"白银"},"11":{"id":11,"name":"你摸不到","key":"11","tier":"棱彩"},"12":{"id":12,"name":"王车易位","key":"12","tier":"白银"},"13":{"id":13,"name":"星界躯体","key":"13","tier":"黄金"},"14":{"id":14,"name":"专属司机","key":"14","tier":"棱彩"},"15":{"id":15,"name":"死亡之环","key":"15","tier":"棱彩"},"16":{"id":16,"name":"连招大师","key":"16","tier":"黄金"},"17":{"id":17,"name":"职业杀手","key":"17","tier":"白银"},"18":{"id":18,"name":"巨像的勇气","key":"18","tier":"棱彩"},"19":{"id":19,"name":"全凭身法","key":"19","tier":"棱彩"},"20":{"id":20,"name":"黎明使者的坚决","key":"20","tier":"黄金"},"21":{"id":21,"name":"防御计略","key":"21","tier":"黄金"},"22":{"id":22,"name":"灵巧","key":"22","tier":"白银"},"23":{"id":23,"name":"魔鬼之舞","key":"23","tier":"黄金"},"24":{"id":24,"name":"择日赴死","key":"24","tier":"黄金"},"25":{"id":25,"name":"俯冲轰炸","key":"25","tier":"白银"},"26":{"id":26,"name":"唯快不破","key":"26","tier":"白银"},"27":{"id":27,"name":"大地苏醒","key":"27","tier":"棱彩"},"28":{"id":28,"name":"侵蚀","key":"28","tier":"白银"},"29":{"id":29,"name":"虚幻武器","key":"29","tier":"黄金"},"30":{"id":30,"name":"尤里卡","key":"30","tier":"棱彩"},"31":{"id":31,"name":"活力焕发","key":"31","tier":"白银"},"32":{"id":32,"name":"裁决使","key":"32","tier":"白银"},"33":{"id":33,"name":"弹簧飞爪","key":"33","tier":"黄金"},"34":{"id":34,"name":"堕落圣盾","key":"34","tier":"白银"},"35":{"id":35,"name":"感受燃烧","key":"35","tier":"棱彩"},"36":{"id":36,"name":"火上浇油","key":"36","tier":"黄金"},"37":{"id":37,"name":"急救用具","key":"37","tier":"白银"},"38":{"id":38,"name":"有始有终","key":"38","tier":"黄金"},"39":{"id":39,"name":"冰霜 幽灵","key":"39","tier":"白银"},"40":{"id":40,"name":"冰封地基","key":"40","tier":"白银"},"41":{"id":41,"name":"歌利亚巨人","key":"41","tier":"棱彩"},"42":{"id":42,"name":"恶趣味","key":"42","tier":"白银"},"43":{"id":43,"name":"位移魔术","key":"43","tier":"白银"},"44":{"id":44,"name":"冰寒","key":"44","tier":"白银"},"45":{"id":45,"name":"炼狱导管","key":"45","tier":"棱彩"},"46":{"id":46,"name":"炼狱龙魂","key":"46","tier":"白银"},"47":{"id":47,"name":"关键暴击","key":"47","tier":"黄金"},"48":{"id":48,"name":"珠光护手","key":"48","tier":"棱彩"},"49":{"id":49,"name":"果汁盒","key":"49","tier":"白银"},"50":{"id":50,"name":"基石法师","key":"50","tier":"黄金"},"51":{"id":51,"name":"点亮他们！","key":"51","tier":"白银"},"52":{"id":52,"name":"闪电打击","key":"52","tier":"黄金"},"53":{"id":53,"name":"科学狂人","key":"53","tier":"棱彩"},"54":{"id":54,"name":"物法皆修","key":"54","tier":"棱彩"},"55":{"id":55,"name":"午夜快递","key":"55","tier":"白银"},"56":{"id":56,"name":"由心及物","key":"56","tier":"白银"},"57":{"id":57,"name":"山脉龙魂","key":"57","tier":"白银"},"58":{"id":58,"name":"秘术冲拳","key":"58","tier":"棱彩"},"59":{"id":59,"name":"神话化身","key":"59","tier":"黄金"},"60":{"id":60,"name":"海洋龙魂","key":"60","tier":"白银"},"61":{"id":61,"name":"回力OK镖","key":"61","tier":"黄金"},"62":{"id":62,"name":"全能龙魂","key":"62","tier":"棱彩"},"63":{"id":63,"name":"狂徒豪气","key":"63","tier":"黄金"},"64":{"id":64,"name":"坚韧","key":"64","tier":"黄金"},"65":{"id":65,"name":"超凡邪恶","key":"65","tier":"黄金"},"66":{"id":66,"name":"量子计算","key":"66","tier":"棱彩"},"67":{"id":67,"name":"古式佳酿","key":"67","tier":"黄金"},"68":{"id":68,"name":"循环往复","key":"68","tier":"黄金"},"69":{"id":69,"name":"退敌力场","key":"69","tier":"白银"},"70":{"id":70,"name":"无休回复","key":"70","tier":"黄金"},"71":{"id":71,"name":"更万用的瞄准镜","key":"71","tier":"黄金"},"72":{"id":72,"name":"炽烈黎明","key":"72","tier":"黄金"},"73":{"id":73,"name":"暗影疾奔","key":"73","tier":"白银"},"74":{"id":74,"name":"缩小射线","key":"74","tier":"黄金"},"75":{"id":75,"name":"慢炖","key":"75","tier":"棱彩"},"76":{"id":76,"name":"天音爆","key":"76","tier":"白银"},"77":{"id":77,"name":"灵魂虹吸","key":"77","tier":"黄金"},"78":{"id":78,"name":"灵魂连接","key":"78","tier":"棱彩"},"79":{"id":79,"name":"战争交响乐","key":"79","tier":"棱彩"},"80":{"id":80,"name":"会心防守","key":"80","tier":"白银"},"81":{"id":81,"name":"踢踏舞","key":"81","tier":"棱彩"},"82":{"id":82,"name":"残暴之力","key":"82","tier":"白银"},"83":{"id":83,"name":"窃贼手套","key":"83","tier":"棱彩"},"84":{"id":84,"name":"穿针引线","key":"84","tier":"黄金"},"85":{"id":85,"name":"折磨之叉","key":"85","tier":"白银"},"86":{"id":86,"name":"精准奇才","key":"86","tier":"棱彩"},"87":{"id":87,"name":"台风","key":"87","tier":"白银"},"88":{"id":88,"name":"终极刷新","key":"88","tier":"棱彩"},"89":{"id":89,"name":"遁入暗影","key":"89","tier":"黄金"},"90":{"id":90,"name":"复仇","key":"90","tier":"黄金"},"91":{"id":91,"name":"良性循环","key":"91","tier":"白银"},"92":{"id":92,"name":"易损","key":"92","tier":"黄金"},"93":{"id":93,"name":"热身动作","key":"93","tier":"白银"},"94":{"id":94,"name":"自愿牺牲","key":"94","tier":"黄金"},"95":{"id":95,"name":"风语者的祝福","key":"95","tier":"棱彩"},"96":{"id":96,"name":"时光之智慧","key":"96","tier":"棱彩"},"97":{"id":97,"name":"巫师式思考","key":"97","tier":"白银"},"98":{"id":98,"name":"急急小子","key":"98","tier":"黄金"},"99":{"id":99,"name":"中娅显灵","key":"99","tier":"棱彩"},"102":{"id":102,"name":"请勿追击","key":"102","tier":"白银"},"103":{"id":103,"name":"面包和黄油","key":"103","tier":"黄金"},"104":{"id":104,"name":"仆从大师","key":"104","tier":"黄金"},"105":{"id":105,"name":"家园卫士","key":"105","tier":"白银"},"107":{"id":107,"name":"接二连三","key":"107","tier":"黄金"},"108":{"id":108,"name":"自我毁灭","key":"108","tier":"白银"},"109":{"id":109,"name":"誓约者","key":"109","tier":"黄金"},"110":{"id":110,"name":"晾衣绳","key":"110","tier":"白银"},"112":{"id":112,"name":"终极不可阻挡","key":"112","tier":"白银"},"113":{"id":113,"name":"老练狙神","key":"113","tier":"黄金"},"115":{"id":115,"name":"最万用的瞄准镜","key":"115","tier":"棱彩"},"116":{"id":116,"name":"闪现向前","key":"116","tier":"黄金"},"118":{"id":118,"name":"会心治疗","key":"118","tier":"黄金"},"120":{"id":120,"name":"超越死亡的效劳","key":"120","tier":"白银"},"123":{"id":123,"name":"召唤师峡谷的轮盘","key":"123","tier":"棱彩"},"125":{"id":125,"name":"副本BOSS","key":"125","tier":"棱彩"},"129":{"id":129,"name":"神射法师","key":"129","tier":"黄金"},"133":{"id":133,"name":"魔法飞弹","key":"133","tier":"黄金"},"134":{"id":134,"name":"亮出你的剑","key":"134","tier":"棱彩"},"135":{"id":135,"name":"法术苏醒","key":"135","tier":"棱彩"},"136":{"id":136,"name":"扇巴掌","key":"136","tier":"白银"},"138":{"id":138,"name":"渴血","key":"138","tier":"白银"},"141":{"id":141,"name":"全心为你","key":"141","tier":"黄金"},"149":{"id":149,"name":"不动如山","key":"149","tier":"黄金"},"150":{"id":150,"name":"面包和果酱","key":"150","tier":"黄金"},"151":{"id":151,"name":"面包和奶酪","key":"151","tier":"黄金"},"152":{"id":152,"name":"任务：钢化你心","key":"152","tier":"黄金"},"154":{"id":154,"name":"任务：海牛阿福的勇士","key":"154","tier":"黄金"},"156":{"id":156,"name":"任务：沃格勒特的巫师帽","key":"156","tier":"棱彩"},"165":{"id":165,"name":"重启","key":"165","tier":"黄金"},"166":{"id":166,"name":"连锁闪电","key":"166","tier":"棱彩"},"170":{"id":170,"name":"万用瞄准镜","key":"170","tier":"白银"},"171":{"id":171,"name":"去质","key":"171","tier":"白银"},"172":{"id":172,"name":"镜花水月","key":"172","tier":"白银"},"174":{"id":174,"name":"镭射眼","key":"174","tier":"棱彩"},"175":{"id":175,"name":"寄生关系","key":"175","tier":"黄金"},"176":{"id":176,"name":"雪球大战！","key":"176","tier":"白银"},"177":{"id":177,"name":"套娃","key":"177","tier":"棱彩"},"180":{"id":180,"name":"超强大脑","key":"180","tier":"黄金"},"181":{"id":181,"name":"重量级打击手","key":"181","tier":"白银"},"187":{"id":187,"name":"闪光弹","key":"187","tier":"白银"},"192":{"id":192,"name":"任务：惩戒天使","key":"192","tier":"黄金"},"193":{"id":193,"name":"星原之准","key":"193","tier":"棱彩"},"194":{"id":194,"name":"精怪魔法","key":"194","tier":"棱彩"},"195":{"id":195,"name":"巨人杀手","key":"195","tier":"棱彩"},"198":{"id":198,"name":"圣火","key":"198","tier":"黄金"},"200":{"id":200,"name":"血亲兄弟","key":"200","tier":"黄金"},"204":{"id":204,"name":"叠角龙","key":"204","tier":"白银"},"205":{"id":205,"name":"物理转魔法","key":"205","tier":"白银"},"206":{"id":206,"name":"魔法转物理","key":"206","tier":"白银"},"207":{"id":207,"name":"纹丝不动","key":"207","tier":"白银"},"208":{"id":208,"name":"轨道镭射","key":"208","tier":"棱彩"},"211":{"id":211,"name":"杀戮时间到了","key":"211","tier":"黄金"},"213":{"id":213,"name":"完全自动化","key":"213","tier":"白银"},"214":{"id":214,"name":"旋转至胜","key":"214","tier":"白银"},"215":{"id":215,"name":"黑暗赐福","key":"215","tier":"黄金"},"216":{"id":216,"name":"恐惧使者","key":"216","tier":"棱彩"},"217":{"id":217,"name":"死亡触摸","key":"217","tier":"黄金"},"218":{"id":218,"name":"亵渎者","key":"218","tier":"白银"},"219":{"id":219,"name":"末日预言者","key":"219","tier":"棱彩"},"220":{"id":220,"name":"连拨击锤","key":"220","tier":"棱彩"},"221":{"id":221,"name":"引路者","key":"221","tier":"白银"},"222":{"id":222,"name":"你的劳动果实","key":"222","tier":"白银"},"223":{"id":223,"name":"召唤师革新","key":"223","tier":"黄金"},"224":{"id":224,"name":"棱彩蛋","key":"224","tier":"棱彩"},"225":{"id":225,"name":"双刀流","key":"225","tier":"棱彩"},"226":{"id":226,"name":"属性！","key":"226","tier":"白银"},"227":{"id":227,"name":"属性叠属性！","key":"227","tier":"黄金"},"228":{"id":228,"name":"属性叠属性叠属性！","key":"228","tier":"棱彩"},"229":{"id":229,"name":"火爆甩卖","key":"229","tier":"白银"},"230":{"id":230,"name":"弹幕天堂","key":"230","tier":"棱彩"},"231":{"id":231,"name":"光明守望者","key":"231","tier":"黄金"},"232":{"id":232,"name":"史莱姆时间","key":"232","tier":"白银"},"233":{"id":233,"name":"终极转盘","key":"233","tier":"棱彩"},"234":{"id":234,"name":"财运锻造器","key":"234","tier":"棱彩"},"236":{"id":236,"name":"诡术恶魔","key":"236","tier":"黄金"},"237":{"id":237,"name":"质变：黄金阶","key":"237","tier":"白银"},"238":{"id":238,"name":"质变：棱彩阶","key":"238","tier":"黄金"},"239":{"id":239,"name":"共生突变","key":"239","tier":"黄金"},"240":{"id":240,"name":"寄生突变","key":"240","tier":"白银"},"241":{"id":241,"name":"帽子戏法","key":"241","tier":"黄金"},"242":{"id":242,"name":"榨汁机","key":"242","tier":"白银"},"243":{"id":243,"name":"质变：混沌","key":"243","tier":"棱彩"},"250":{"id":250,"name":"一板一眼","key":"250","tier":"黄金"},"251":{"id":251,"name":"疼痛钝感","key":"251","tier":"白银"},"301":{"id":301,"name":"神圣干预","key":"301","tier":"黄金"},"302":{"id":302,"name":"献祭：换取白银阶","key":"302","tier":"白银"},"303":{"id":303,"name":"献祭：换取黄金阶","key":"303","tier":"黄金"},"304":{"id":304,"name":"献祭：换取棱彩阶","key":"304","tier":"棱彩"},"305":{"id":305,"name":"练腿日","key":"305","tier":"白银"},"306":{"id":306,"name":"招架","key":"306","tier":"白银"},"307":{"id":307,"name":"昏睡吹箭","key":"307","tier":"黄金"},"308":{"id":308,"name":"火狐","key":"308","tier":"白银"},"309":{"id":309,"name":"还有我的斧头！","key":"309","tier":"黄金"},"310":{"id":310,"name":"小丑学院","key":"310","tier":"棱彩"},"311":{"id":311,"name":"溢流","key":"311","tier":"黄金"},"312":{"id":312,"name":"我们马上就回来","key":"312","tier":"黄金"},"313":{"id":313,"name":"坦克引擎","key":"313","tier":"黄金"},"314":{"id":314,"name":"解脱者","key":"314","tier":"黄金"},"315":{"id":315,"name":"盈能施法者","key":"315","tier":"黄金"},"316":{"id":316,"name":"烈性毒液","key":"316","tier":"白银"},"317":{"id":317,"name":"潘朵拉的盒子","key":"317","tier":"棱彩"},"318":{"id":318,"name":"任务：疯狂帽子人","key":"318","tier":"黄金"},"319":{"id":319,"name":"任务：三圣宝","key":"319","tier":"黄金"},"320":{"id":320,"name":"精算风险","key":"320","tier":"白银"},"321":{"id":321,"name":"保镖","key":"321","tier":"黄金"},"322":{"id":322,"name":"强化之能量","key":"322","tier":"白银"},"323":{"id":323,"name":"地狱三头犬","key":"323","tier":"棱彩"},"324":{"id":324,"name":"勇中最勇","key":"324","tier":"白银"},"326":{"id":326,"name":"灵之灌注","key":"326","tier":"白银"},"327":{"id":327,"name":"不灭守护","key":"327","tier":"黄金"},"328":{"id":328,"name":"恶火束链","key":"328","tier":"棱彩"},"329":{"id":329,"name":"死灵法师","key":"329","tier":"棱彩"},"330":{"id":330,"name":"剥夺","key":"330","tier":"白银"},"331":{"id":331,"name":"多功能工具","key":"331","tier":"黄金"},"332":{"id":332,"name":"鲜血法师","key":"332","tier":"棱彩"},"333":{"id":333,"name":"任务：熔铸之神的仪式","key":"333","tier":"棱彩"},"334":{"id":334,"name":"幻像","key":"334","tier":"棱彩"},"335":{"id":335,"name":"避难所","key":"335","tier":"白银"},"336":{"id":336,"name":"瞄准脑袋","key":"336","tier":"黄金"},"338":{"id":338,"name":"蜂巢思维","key":"338","tier":"棱彩"},"340":{"id":340,"name":"获得一个棱彩阶属性锻造器","key":"340","tier":"特殊选择"},"341":{"id":341,"name":"获得一个强化符文栏位","key":"341","tier":"特殊选择"},"342":{"id":342,"name":"等级类强化符文","key":"342","tier":"特殊选择"},"343":{"id":343,"name":"正义之怒","key":"343","tier":"棱彩"},"344":{"id":344,"name":"能量充沛","key":"344","tier":"白银"},"345":{"id":345,"name":"魔法少女","key":"345","tier":"棱彩"},"346":{"id":346,"name":"面包三明治","key":"346","tier":"棱彩"},"347":{"id":347,"name":"炼金科技纯化器","key":"347","tier":"特殊选择"},"348":{"id":348,"name":"夺命剃刀","key":"348","tier":"特殊选择"},"349":{"id":349,"name":"去质器","key":"349","tier":"特殊选择"},"350":{"id":350,"name":"附魔药瓶","key":"350","tier":"特殊选择"},"351":{"id":351,"name":"冰霜之锤","key":"351","tier":"特殊选择"},"354":{"id":354,"name":"监视残存物","key":"354","tier":"特殊选择"},"355":{"id":355,"name":"获得属性锻造器","key":"355","tier":"特殊选择"},"356":{"id":356,"name":"银汤匙","key":"356","tier":"白银"},"357":{"id":357,"name":"双管齐下","key":"357","tier":"黄金"},"358":{"id":358,"name":"狼灵狂热","key":"358","tier":"特殊选择"},"359":{"id":359,"name":"羊灵生息","key":"359","tier":"特殊选择"},"361":{"id":361,"name":"与【恶魔】结盟","key":"361","tier":"特殊选择"},"362":{"id":362,"name":"与【猎人】结盟","key":"362","tier":"特殊选择"},"364":{"id":364,"name":"替换强化符文","key":"364","tier":"特殊选择"},"365":{"id":365,"name":"戒绝财富","key":"365","tier":"特殊选择"},"366":{"id":366,"name":"戒绝权力","key":"366","tier":"特殊选择"},"367":{"id":367,"name":"戒绝风险","key":"367","tier":"特殊选择"},"368":{"id":368,"name":"渴望财富","key":"368","tier":"特殊选择"},"369":{"id":369,"name":"渴望权力","key":"369","tier":"特殊选择"},"370":{"id":370,"name":"渴望风险","key":"370","tier":"特殊选择"},"371":{"id":371,"name":"强求财富","key":"371","tier":"特殊选择"},"372":{"id":372,"name":"强求权力","key":"372","tier":"特殊选择"},"373":{"id":373,"name":"强求风险","key":"373","tier":"特殊选择"},"374":{"id":374,"name":"米饭和鸡肉","key":"374","tier":"黄金"},"375":{"id":375,"name":"米饭和鱼肉","key":"375","tier":"黄金"},"376":{"id":376,"name":"米饭和猪肉","key":"376","tier":"黄金"},"377":{"id":377,"name":"炒饭组合","key":"377","tier":"棱彩"},"378":{"id":378,"name":"质变：白银阶","key":"378","tier":"棱彩"},"379":{"id":379,"name":"野火","key":"379","tier":"棱彩"},"380":{"id":380,"name":"仁慈","key":"380","tier":"黄金"},"381":{"id":381,"name":"拾荒者","key":"381","tier":"黄金"},"383":{"id":383,"name":"恶魔之握","key":"383","tier":"黄金"},"384":{"id":384,"name":"法术工艺","key":"384","tier":"棱彩"},"387":{"id":387,"name":"大龙能量","key":"387","tier":"黄金"},"388":{"id":388,"name":"炫彩跃动","key":"388","tier":"黄金"},"389":{"id":389,"name":"变废为宝","key":"389","tier":"白银"},"390":{"id":390,"name":"不稳定突变","key":"390","tier":"黄金"},"391":{"id":391,"name":"白手起家","key":"391","tier":"白银"},"392":{"id":392,"name":"诈骗者之球","key":"392","tier":"特殊选择"},"393":{"id":393,"name":"艾卡西亚的陷落","key":"393","tier":"棱彩"},"394":{"id":394,"name":"变废为宝","key":"394","tier":"白银"},"396":{"id":396,"name":"死亡交易者","key":"396","tier":"棱彩"},"397":{"id":397,"name":"他们心里有只狗","key":"397","tier":"棱彩"},"404":{"id":404,"name":"404 强化符文未找到","key":"404","tier":"白银"},"405":{"id":405,"name":"强化符文405","key":"405","tier":"棱彩"},"1001":{"id":1001,"name":"泰坦的坚决","key":"1001","tier":"棱彩"},"1002":{"id":1002,"name":"尖端发明家","key":"1002","tier":"黄金"},"1004":{"id":1004,"name":"回归基本功","key":"1004","tier":"棱彩"},"1005":{"id":1005,"name":"喂呜喂呜","key":"1005","tier":"黄金"},"1006":{"id":1006,"name":"利刃华尔兹","key":"1006","tier":"棱彩"},"1007":{"id":1007,"name":"大力","key":"1007","tier":"白银"},"1009":{"id":1009,"name":"霸符兄弟","key":"1009","tier":"白银"},"1011":{"id":1011,"name":"你摸不到","key":"1011","tier":"棱彩"},"1013":{"id":1013,"name":"星界躯体","key":"1013","tier":"黄金"},"1015":{"id":1015,"name":"死亡之环","key":"1015","tier":"棱彩"},"1018":{"id":1018,"name":"巨像的勇气","key":"1018","tier":"棱彩"},"1019":{"id":1019,"name":"全凭身法","key":"1019","tier":"棱彩"},"1020":{"id":1020,"name":"黎明使者的坚决","key":"1020","tier":"黄金"},"1022":{"id":1022,"name":"灵巧","key":"1022","tier":"白银"},"1023":{"id":1023,"name":"魔鬼之舞","key":"1023","tier":"黄金"},"1025":{"id":1025,"name":"俯冲轰炸","key":"1025","tier":"白银"},"1026":{"id":1026,"name":"唯快不破","key":"1026","tier":"白银"},"1027":{"id":1027,"name":"大地苏醒","key":"1027","tier":"棱彩"},"1028":{"id":1028,"name":"侵蚀","key":"1028","tier":"白银"},"1029":{"id":1029,"name":"虚幻武器","key":"1029","tier":"黄金"},"1030":{"id":1030,"name":"尤里卡","key":"1030","tier":"棱彩"},"1032":{"id":1032,"name":"裁决使","key":"1032","tier":"黄金"},"1034":{"id":1034,"name":"防护面纱","key":"1034","tier":"白银"},"1035":{"id":1035,"name":"感受燃烧","key":"1035","tier":"棱彩"},"1036":{"id":1036,"name":"火上浇油","key":"1036","tier":"黄金"},"1037":{"id":1037,"name":"急救用具","key":"1037","tier":"白银"},"1038":{"id":1038,"name":"有始有终","key":"1038","tier":"黄金"},"1039":{"id":1039,"name":"冰霜 幽灵","key":"1039","tier":"白银"},"1041":{"id":1041,"name":"歌利亚巨人","key":"1041","tier":"棱彩"},"1042":{"id":1042,"name":"恶趣味","key":"1042","tier":"白银"},"1044":{"id":1044,"name":"冰寒","key":"1044","tier":"白银"},"1045":{"id":1045,"name":"炼狱导管","key":"1045","tier":"棱彩"},"1046":{"id":1046,"name":"炼狱龙魂","key":"1046","tier":"白银"},"1047":{"id":1047,"name":"关键暴击","key":"1047","tier":"黄金"},"1048":{"id":1048,"name":"珠光护手","key":"1048","tier":"棱彩"},"1050":{"id":1050,"name":"基石法师","key":"1050","tier":"黄金"},"1051":{"id":1051,"name":"点亮他们！","key":"1051","tier":"白银"},"1052":{"id":1052,"name":"闪电打击","key":"1052","tier":"黄金"},"1053":{"id":1053,"name":"科学狂人","key":"1053","tier":"棱彩"},"1054":{"id":1054,"name":"物法皆修","key":"1054","tier":"棱彩"},"1056":{"id":1056,"name":"由心及物","key":"1056","tier":"白银"},"1057":{"id":1057,"name":"山脉龙魂","key":"1057","tier":"白银"},"1058":{"id":1058,"name":"秘术冲拳","key":"1058","tier":"棱彩"},"1060":{"id":1060,"name":"海洋龙魂","key":"1060","tier":"白银"},"1061":{"id":1061,"name":"回力OK镖","key":"1061","tier":"黄金"},"1062":{"id":1062,"name":"全能龙魂","key":"1062","tier":"棱彩"},"1063":{"id":1063,"name":"狂徒豪气","key":"1063","tier":"黄金"},"1064":{"id":1064,"name":"坚韧","key":"1064","tier":"黄金"},"1066":{"id":1066,"name":"量子计算","key":"1066","tier":"棱彩"},"1067":{"id":1067,"name":"活力焕发","key":"1067","tier":"黄金"},"1068":{"id":1068,"name":"循环往复","key":"1068","tier":"黄金"},"1069":{"id":1069,"name":"退敌力场","key":"1069","tier":"白银"},"1070":{"id":1070,"name":"无休回复","key":"1070","tier":"黄金"},"1071":{"id":1071,"name":"更万用的瞄准镜","key":"1071","tier":"黄金"},"1072":{"id":1072,"name":"炽烈黎明","key":"1072","tier":"黄金"},"1073":{"id":1073,"name":"暗影疾奔","key":"1073","tier":"白银"},"1074":{"id":1074,"name":"缩小射线","key":"1074","tier":"黄金"},"1075":{"id":1075,"name":"慢炖","key":"1075","tier":"棱彩"},"1076":{"id":1076,"name":"天音爆","key":"1076","tier":"白银"},"1077":{"id":1077,"name":"灵魂虹吸","key":"1077","tier":"黄金"},"1079":{"id":1079,"name":"战争交响乐","key":"1079","tier":"棱彩"},"1080":{"id":1080,"name":"会心防御","key":"1080","tier":"白银"},"1081":{"id":1081,"name":"踢踏舞","key":"1081","tier":"棱彩"},"1082":{"id":1082,"name":"残暴之力","key":"1082","tier":"白银"},"1084":{"id":1084,"name":"穿针引线","key":"1084","tier":"黄金"},"1085":{"id":1085,"name":"折磨者","key":"1085","tier":"白银"},"1086":{"id":1086,"name":"精准奇才","key":"1086","tier":"棱彩"},"1087":{"id":1087,"name":"台风","key":"1087","tier":"白银"},"1088":{"id":1088,"name":"终极刷新","key":"1088","tier":"棱彩"},"1092":{"id":1092,"name":"易损","key":"1092","tier":"黄金"},"1095":{"id":1095,"name":"风语者的祝福","key":"1095","tier":"棱彩"},"1097":{"id":1097,"name":"巫师式思考","key":"1097","tier":"白银"},"1098":{"id":1098,"name":"急急小子","key":"1098","tier":"黄金"},"1103":{"id":1103,"name":"面包和黄油","key":"1103","tier":"黄金"},"1104":{"id":1104,"name":"仆从大师","key":"1104","tier":"黄金"},"1105":{"id":1105,"name":"家园卫士","key":"1105","tier":"白银"},"1107":{"id":1107,"name":"接二连三","key":"1107","tier":"黄金"},"1108":{"id":1108,"name":"自我毁灭","key":"1108","tier":"白银"},"1112":{"id":1112,"name":"终极不可阻挡","key":"1112","tier":"白银"},"1113":{"id":1113,"name":"老练狙神","key":"1113","tier":"黄金"},"1115":{"id":1115,"name":"最万用的瞄准镜","key":"1115","tier":"棱彩"},"1116":{"id":1116,"name":"闪现向前","key":"1116","tier":"黄金"},"1118":{"id":1118,"name":"会心治疗","key":"1118","tier":"黄金"},"1129":{"id":1129,"name":"神射法师","key":"1129","tier":"黄金"},"1133":{"id":1133,"name":"魔法飞弹","key":"1133","tier":"黄金"},"1134":{"id":1134,"name":"亮出你的剑","key":"1134","tier":"棱彩"},"1136":{"id":1136,"name":"扇巴掌","key":"1136","tier":"白银"},"1138":{"id":1138,"name":"渴血","key":"1138","tier":"白银"},"1141":{"id":1141,"name":"全心为你","key":"1141","tier":"黄金"},"1149":{"id":1149,"name":"不动如山","key":"1149","tier":"黄金"},"1150":{"id":1150,"name":"面包和果酱","key":"1150","tier":"黄金"},"1151":{"id":1151,"name":"面包和奶酪","key":"1151","tier":"黄金"},"1152":{"id":1152,"name":"钢化你心","key":"1152","tier":"黄金"},"1154":{"id":1154,"name":"海牛阿福的勇士","key":"1154","tier":"棱彩"},"1156":{"id":1156,"name":"沃格勒特的巫师帽","key":"1156","tier":"棱彩"},"1170":{"id":1170,"name":"万用瞄准镜","key":"1170","tier":"白银"},"1180":{"id":1180,"name":"超强大脑","key":"1180","tier":"黄金"},"1181":{"id":1181,"name":"重量级打击手","key":"1181","tier":"白银"},"1187":{"id":1187,"name":"闪光弹","key":"1187","tier":"白银"},"1194":{"id":1194,"name":"精怪魔法","key":"1194","tier":"棱彩"},"1195":{"id":1195,"name":"巨人杀手","key":"1195","tier":"棱彩"},"1198":{"id":1198,"name":"圣火","key":"1198","tier":"黄金"},"1204":{"id":1204,"name":"叠角龙","key":"1204","tier":"白银"},"1205":{"id":1205,"name":"物理转魔法","key":"1205","tier":"白银"},"1206":{"id":1206,"name":"魔法转物理","key":"1206","tier":"白银"},"1208":{"id":1208,"name":"轨道镭射","key":"1208","tier":"棱彩"},"1211":{"id":1211,"name":"杀戮时间到了","key":"1211","tier":"黄金"},"1214":{"id":1214,"name":"旋转至胜","key":"1214","tier":"白银"},"1220":{"id":1220,"name":"连拨击锤","key":"1220","tier":"棱彩"},"1225":{"id":1225,"name":"双刀流","key":"1225","tier":"棱彩"},"1237":{"id":1237,"name":"质变：黄金阶","key":"1237","tier":"白银"},"1238":{"id":1238,"name":"质变：棱彩阶","key":"1238","tier":"黄金"},"1243":{"id":1243,"name":"质变：混沌","key":"1243","tier":"棱彩"},"1250":{"id":1250,"name":"一板一眼","key":"1250","tier":"黄金"},"1301":{"id":1301,"name":"神圣干预","key":"1301","tier":"黄金"},"1305":{"id":1305,"name":"练腿日","key":"1305","tier":"白银"},"1308":{"id":1308,"name":"火狐","key":"1308","tier":"白银"},"1310":{"id":1310,"name":"小丑学院","key":"1310","tier":"棱彩"},"1311":{"id":1311,"name":"溢流","key":"1311","tier":"黄金"},"1313":{"id":1313,"name":"作弊：我能回城！","key":"1313","tier":"黄金"},"1314":{"id":1314,"name":"强力护盾","key":"1314","tier":"白银"},"1315":{"id":1315,"name":"快中求稳","key":"1315","tier":"白银"},"1316":{"id":1316,"name":"刃下生风","key":"1316","tier":"白银"},"1317":{"id":1317,"name":"升级：弯刀","key":"1317","tier":"白银"},"1318":{"id":1318,"name":"升级：中娅","key":"1318","tier":"白银"},"1319":{"id":1319,"name":"升级：献祭","key":"1319","tier":"白银"},"1320":{"id":1320,"name":"升级：收集者","key":"1320","tier":"白银"},"1321":{"id":1321,"name":"砍伤","key":"1321","tier":"棱彩"},"1322":{"id":1322,"name":"罪恶快感","key":"1322","tier":"黄金"},"1323":{"id":1323,"name":"残忍","key":"1323","tier":"棱彩"},"1324":{"id":1324,"name":"蛋白粉奶昔","key":"1324","tier":"棱彩"},"1325":{"id":1325,"name":"玻璃大炮","key":"1325","tier":"棱彩"},"1326":{"id":1326,"name":"夜狩","key":"1326","tier":"黄金"},"1327":{"id":1327,"name":"坚若磐石","key":"1327","tier":"白银"},"1328":{"id":1328,"name":"暴击律动","key":"1328","tier":"黄金"},"1329":{"id":1329,"name":"史上最大雪球","key":"1329","tier":"棱彩"},"1330":{"id":1330,"name":"活力再生","key":"1330","tier":"白银"},"1331":{"id":1331,"name":"至高天诺言","key":"1331","tier":"棱彩"},"1332":{"id":1332,"name":"不祥契约","key":"1332","tier":"棱彩"},"1333":{"id":1333,"name":"逃跑计划","key":"1333","tier":"白银"},"1334":{"id":1334,"name":"升级：雪球","key":"1334","tier":"黄金"},"1335":{"id":1335,"name":"夺金","key":"1335","tier":"棱彩"},"1336":{"id":1336,"name":"升级：无尽之刃","key":"1336","tier":"黄金"},"1337":{"id":1337,"name":"尊我为王","key":"1337","tier":"棱彩"},"1338":{"id":1338,"name":"升级：狂妄","key":"1338","tier":"黄金"},"1339":{"id":1339,"name":"激光治疗","key":"1339","tier":"棱彩"},"1340":{"id":1340,"name":"升级：米凯尔的祝福","key":"1340","tier":"棱彩"},"1341":{"id":1341,"name":"帽上加帽","key":"1341","tier":"白银"},"1342":{"id":1342,"name":"雪球扭蛋机","key":"1342","tier":"黄金"},"1343":{"id":1343,"name":"王中王，靴中靴","key":"1343","tier":"棱彩"},"1344":{"id":1344,"name":"最终形态","key":"1344","tier":"棱彩"},"1345":{"id":1345,"name":"心灵净化","key":"1345","tier":"黄金"},"1346":{"id":1346,"name":"吸血习性","key":"1346","tier":"黄金"},"1347":{"id":1347,"name":"吵闹鬼","key":"1347","tier":"白银"},"1348":{"id":1348,"name":"闪闪现现","key":"1348","tier":"白银"},"1349":{"id":1349,"name":"终极唤醒","key":"1349","tier":"棱彩"},"1353":{"id":1353,"name":"坦克引擎","key":"1353","tier":"黄金"},"1356":{"id":1356,"name":"暴击飞弹","key":"1356","tier":"黄金"},"1358":{"id":1358,"name":"弹球","key":"1358","tier":"黄金"},"1361":{"id":1361,"name":"艾卡西亚的陷落","key":"1361","tier":"棱彩"},"1372":{"id":1372,"name":"小猫咪找妈妈","key":"1372","tier":"棱彩"},"1373":{"id":1373,"name":"缩小引擎","key":"1373","tier":"黄金"},"1375":{"id":1375,"name":"吞噬灵魂","key":"1375","tier":"黄金"},"1379":{"id":1379,"name":"升级：花晓之剑","key":"1379","tier":"棱彩"},"1384":{"id":1384,"name":"捐赠","key":"1384","tier":"黄金"},"1386":{"id":1386,"name":"转得我眩晕了","key":"1386","tier":"白银"},"1388":{"id":1388,"name":"无限循环往复","key":"1388","tier":"棱彩"},"1389":{"id":1389,"name":"男爵之手","key":"1389","tier":"棱彩"},"1390":{"id":1390,"name":"超凡邪恶","key":"1390","tier":"黄金"},"1391":{"id":1391,"name":"红包","key":"1391","tier":"黄金"},"1392":{"id":1392,"name":"神圣雪球","key":"1392","tier":"棱彩"},"1397":{"id":1397,"name":"地狱三头犬","key":"1397","tier":"棱彩"},"1400":{"id":1400,"name":"最终都市列车","key":"1400","tier":"黄金"},"1401":{"id":1401,"name":"生机迸发","key":"1401","tier":"黄金"},"1402":{"id":1402,"name":"属性叠属性叠属性！","key":"1402","tier":"棱彩"},"1403":{"id":1403,"name":"属性叠属性！","key":"1403","tier":"黄金"},"1404":{"id":1404,"name":"属性！","key":"1404","tier":"白银"},"1405":{"id":1405,"name":"速度恶魔","key":"1405","tier":"白银"},"1406":{"id":1406,"name":"祖母的辣椒油","key":"1406","tier":"黄金"},"1409":{"id":1409,"name":"魄罗爆破手","key":"1409","tier":"黄金"},"1411":{"id":1411,"name":"升级：荆棘之甲","key":"1411","tier":"白银"},"1413":{"id":1413,"name":"和我一起困在这里","key":"1413","tier":"棱彩"},"1414":{"id":1414,"name":"卡皮巴拉空投","key":"1414","tier":"棱彩"},"1415":{"id":1415,"name":"双生火焰","key":"1415","tier":"白银"},"1416":{"id":1416,"name":"海克斯科技龙魂","key":"1416","tier":"白银"},"1418":{"id":1418,"name":"砸开那颗蛋","key":"1418","tier":"白银"},"1420":{"id":1420,"name":"咏叹奏鸣","key":"1420","tier":"黄金"},"1421":{"id":1421,"name":"舞会女王","key":"1421","tier":"棱彩"},"1424":{"id":1424,"name":"？？？","key":"1424","tier":"棱彩"},"1996":{"id":1996,"name":"升级：耀光","key":"1996","tier":"黄金"},"2001":{"id":2001,"name":"当心小蛋糕！","key":"2001","tier":"棱彩"},"2002":{"id":2002,"name":"虚空裂隙","key":"2002","tier":"棱彩"},"2003":{"id":2003,"name":"魄罗之王的弹跳","key":"2003","tier":"棱彩"},"2004":{"id":2004,"name":"信念者的强化","key":"2004","tier":"棱彩"},"2005":{"id":2005,"name":"扳机炼狱","key":"2005","tier":"棱彩"},"2006":{"id":2006,"name":"飞身踢","key":"2006","tier":"棱彩"},"2007":{"id":2007,"name":"你肩上的恶魔","key":"2007","tier":"棱彩"},"2008":{"id":2008,"name":"负重爆气","key":"2008","tier":"白银"},"2009":{"id":2009,"name":"狂热者","key":"2009","tier":"白银"},"2010":{"id":2010,"name":"双发快射","key":"2010","tier":"棱彩"},"2016":{"id":2016,"name":"注魔","key":"2016","tier":"白银"},"2018":{"id":2018,"name":"纯粹主义者 - 术师","key":"2018","tier":"白银"},"2024":{"id":2024,"name":"由暴生急","key":"2024","tier":"白银"},"2026":{"id":2026,"name":"杀意翻涌","key":"2026","tier":"白银"},"2031":{"id":2031,"name":"空投熊","key":"2031","tier":"棱彩"},"2032":{"id":2032,"name":"鲨鱼诱饵","key":"2032","tier":"黄金"},"2034":{"id":2034,"name":"鲨鱼暴风","key":"2034","tier":"黄金"},"2042":{"id":2042,"name":"藏身草丛","key":"2042","tier":"黄金"},"2043":{"id":2043,"name":"自然即是治愈","key":"2043","tier":"黄金"},"2046":{"id":2046,"name":"魄罗蛮冲","key":"2046","tier":"棱彩"},"2054":{"id":2054,"name":"三重射击","key":"2054","tier":"棱彩"},"2055":{"id":2055,"name":"多重射击","key":"2055","tier":"棱彩"},"2062":{"id":2062,"name":"回响施放","key":"2062","tier":"棱彩"},"2063":{"id":2063,"name":"位面转移","key":"2063","tier":"棱彩"},"2064":{"id":2064,"name":"快步","key":"2064","tier":"黄金"},"2065":{"id":2065,"name":"惊惧","key":"2065","tier":"黄金"},"2072":{"id":2072,"name":"咒语裂变","key":"2072","tier":"棱彩"},"2073":{"id":2073,"name":"虹吸","key":"2073","tier":"白银"},"2076":{"id":2076,"name":"保持坚定","key":"2076","tier":"白银"},"2077":{"id":2077,"name":"贪欲束缚","key":"2077","tier":"黄金"},"2078":{"id":2078,"name":"连锁反应","key":"2078","tier":"黄金"},"2080":{"id":2080,"name":"冰雪爆裂","key":"2080","tier":"黄金"},"2082":{"id":2082,"name":"我们的治疗","key":"2082","tier":"黄金"},"2083":{"id":2083,"name":"牙仙子","key":"2083","tier":"黄金"},"2087":{"id":2087,"name":"大法师","key":"2087","tier":"棱彩"},"2088":{"id":2088,"name":"下雪天","key":"2088","tier":"白银"},"2089":{"id":2089,"name":"哎哟，我的硬币！","key":"2089","tier":"黄金"},"2091":{"id":2091,"name":"无尽大杀四方","key":"2091","tier":"黄金"},"2095":{"id":2095,"name":"掷骰狂人","key":"2095","tier":"棱彩"},"2096":{"id":2096,"name":"小小的额外帮助","key":"2096","tier":"黄金"},"2097":{"id":2097,"name":"虚空冲刺","key":"2097","tier":"黄金"},"2098":{"id":2098,"name":"吃过路兵","key":"2098","tier":"棱彩"},"2099":{"id":2099,"name":"飞升仪式","key":"2099","tier":"棱彩"},"2100":{"id":2100,"name":"急速之追求","key":"2100","tier":"黄金"},"2102":{"id":2102,"name":"高压锅","key":"2102","tier":"黄金"},"2103":{"id":2103,"name":"狙神飞星","key":"2103","tier":"黄金"},"2104":{"id":2104,"name":"灵魄炸弹","key":"2104","tier":"棱彩"},"2107":{"id":2107,"name":"濒死悟道","key":"2107","tier":"棱彩"},"2108":{"id":2108,"name":"主玩辅助","key":"2108","tier":"白银"},"2109":{"id":2109,"name":"复位","key":"2109","tier":"黄金"},"2111":{"id":2111,"name":"邦！","key":"2111","tier":"黄金"},"2115":{"id":2115,"name":"软弹啪叽抓","key":"2115","tier":"棱彩"},"2116":{"id":2116,"name":"威能之追求","key":"2116","tier":"黄金"},"2118":{"id":2118,"name":"大招工具人","key":"2118","tier":"棱彩"},"2119":{"id":2119,"name":"过量延伸者","key":"2119","tier":"黄金"},"2123":{"id":2123,"name":"超负荷","key":"2123","tier":"棱彩"},"2125":{"id":2125,"name":"前进时间到","key":"2125","tier":"白银"},"2126":{"id":2126,"name":"装填","key":"2126","tier":"黄金"},"2127":{"id":2127,"name":"大师铸就","key":"2127","tier":"白银"},"2128":{"id":2128,"name":"炽燃利息","key":"2128","tier":"黄金"},"2129":{"id":2129,"name":"地形专家","key":"2129","tier":"黄金"},"2131":{"id":2131,"name":"别停止引导","key":"2131","tier":"白银"},"2132":{"id":2132,"name":"术士果汁盒","key":"2132","tier":"黄金"},"2133":{"id":2133,"name":"仁慈打击","key":"2133","tier":"黄金"},"2134":{"id":2134,"name":"电涌力场","key":"2134","tier":"棱彩"},"2135":{"id":2135,"name":"针插垫","key":"2135","tier":"棱彩"},"2136":{"id":2136,"name":"可靠武器","key":"2136","tier":"白银"},"2137":{"id":2137,"name":"轻拍背部","key":"2137","tier":"黄金"},"2138":{"id":2138,"name":"自适应防护","key":"2138","tier":"白银"},"2139":{"id":2139,"name":"豪猪","key":"2139","tier":"黄金"},"2140":{"id":2140,"name":"升级：贪欲九头蛇","key":"2140","tier":"黄金"},"2141":{"id":2141,"name":"终极九头蛇","key":"2141","tier":"棱彩"},"2143":{"id":2143,"name":"升级：焚天","key":"2143","tier":"黄金"},"2144":{"id":2144,"name":"加固护盾","key":"2144","tier":"白银"},"2148":{"id":2148,"name":"双重打击","key":"2148","tier":"白银"},"2157":{"id":2157,"name":"升级：死亡之舞","key":"2157","tier":"白银"},"3004":{"id":3004,"name":"罪恶快感！","key":"3004","tier":"黄金"},"3016":{"id":3016,"name":"伤不过三","key":"3016","tier":"棱彩"},"3018":{"id":3018,"name":"大腕","key":"3018","tier":"棱彩"},"3025":{"id":3025,"name":"音之屏障","key":"3025","tier":"白银"},"3036":{"id":3036,"name":"翻倍时间","key":"3036","tier":"黄金"},"3039":{"id":3039,"name":"拯救","key":"3039","tier":"黄金"},"3048":{"id":3048,"name":"弹跳蜜蜂","key":"3048","tier":"棱彩"},"3049":{"id":3049,"name":"装甲冲击","key":"3049","tier":"黄金"},"3051":{"id":3051,"name":"蓝色屏障","key":"3051","tier":"白银"},"3052":{"id":3052,"name":"远射天资","key":"3052","tier":"白银"},"3053":{"id":3053,"name":"热舞怪兽","key":"3053","tier":"棱彩"},"3055":{"id":3055,"name":"终极循环往复","key":"3055","tier":"白银"},"3058":{"id":3058,"name":"嗡嗡怪兽","key":"3058","tier":"黄金"},"3059":{"id":3059,"name":"没法力，没问题","key":"3059","tier":"白银"},"3060":{"id":3060,"name":"单曲红人","key":"3060","tier":"黄金"},"3063":{"id":3063,"name":"溺水之赠礼","key":"3063","tier":"白银"},"3071":{"id":3071,"name":"黄铜爆音","key":"3071","tier":"黄金"},"3075":{"id":3075,"name":"反冲","key":"3075","tier":"黄金"},"3078":{"id":3078,"name":"鼓声暴起 低音轰鸣","key":"3078","tier":"黄金"},"3079":{"id":3079,"name":"死之舞","key":"3079","tier":"棱彩"},"3081":{"id":3081,"name":"命运之武器","key":"3081","tier":"黄金"},"3085":{"id":3085,"name":"灵魂乐流","key":"3085","tier":"白银"},"3086":{"id":3086,"name":"小蜜蜂！！！","key":"3086","tier":"黄金"},"3088":{"id":3088,"name":"深红钴蓝闪光","key":"3088","tier":"黄金"},"3094":{"id":3094,"name":"巫妖大脑","key":"3094","tier":"白银"},"3116":{"id":3116,"name":"将他们放倒倒倒","key":"3116","tier":"黄金"},"3118":{"id":3118,"name":"奥术公理","key":"3118","tier":"黄金"},"3121":{"id":3121,"name":"水果化","key":"3121","tier":"白银"},"3123":{"id":3123,"name":"珠光手镯","key":"3123","tier":"黄金"},"3129":{"id":3129,"name":"吸元秘术","key":"3129","tier":"黄金"},"3131":{"id":3131,"name":"屹立不倒","key":"3131","tier":"黄金"},"3132":{"id":3132,"name":"王冠之重","key":"3132","tier":"黄金"},"3134":{"id":3134,"name":"孤勇者","key":"3134","tier":"白银"},"3149":{"id":3149,"name":"一起抱抱","key":"3149","tier":"棱彩"},"3150":{"id":3150,"name":"升级：风暴狂涌","key":"3150","tier":"黄金"},"3159":{"id":3159,"name":"登峰造极境","key":"3159","tier":"棱彩"},"3163":{"id":3163,"name":"迷人蝴蝶","key":"3163","tier":"黄金"},"3170":{"id":3170,"name":"重型","key":"3170","tier":"黄金"},"3171":{"id":3171,"name":"力量","key":"3171","tier":"黄金"},"3172":{"id":3172,"name":"鞭挞","key":"3172","tier":"黄金"},"3173":{"id":3173,"name":"厄运","key":"3173","tier":"黄金"},"3176":{"id":3176,"name":"   ","key":"3176","tier":"黄金"},"3262":{"id":3262,"name":"史莱姆时间","key":"3262","tier":"白银"},"3263":{"id":3263,"name":"超坚定风采","key":"3263","tier":"黄金"},"3264":{"id":3264,"name":"秘术卫士","key":"3264","tier":"白银"},"3265":{"id":3265,"name":"坚不可破","key":"3265","tier":"白银"},"7001":{"id":7001,"name":"升级：兹若特传送门","key":"7001","tier":"白银"},"7002":{"id":7002,"name":"黑切联盟","key":"7002","tier":"黄金"},"7003":{"id":7003,"name":"或杀或死","key":"7003","tier":"棱彩"},"7004":{"id":7004,"name":"一饮而尽","key":"7004","tier":"白银"},"7005":{"id":7005,"name":"欲速则不达","key":"7005","tier":"棱彩"},"7006":{"id":7006,"name":"又快又狠","key":"7006","tier":"白银"},"7007":{"id":7007,"name":"升级：冥火之拥","key":"7007","tier":"黄金"},"7008":{"id":7008,"name":"多兰的最铁粉丝","key":"7008","tier":"棱彩"},"7009":{"id":7009,"name":"升级：激发之匣","key":"7009","tier":"黄金"},"7010":{"id":7010,"name":"时光发条：心之钢","key":"7010","tier":"黄金"},"7011":{"id":7011,"name":"真正的永恒","key":"7011","tier":"棱彩"},"7012":{"id":7012,"name":"海克斯核心","key":"7012","tier":"棱彩"},"7013":{"id":7013,"name":"主玩打野之精魄","key":"7013","tier":"黄金"},"7014":{"id":7014,"name":"拱火诱饵","key":"7014","tier":"白银"},"7015":{"id":7015,"name":"召唤师的游猎","key":"7015","tier":"白银"},"12317":{"id":12317,"name":"潘朵拉的盒子","key":"12317","tier":"棱彩"}}},"totalChampions":173,"demoMeta":null};
const catalog = __embedded.catalog;
function bootCinema(matches, liveMeta) {
// Pure Web Audio API 108 BPM Hextech Spider-Verse Lo-Fi Synth Groove + Tactile Comic SFX (zero external files, 100% CSP-safe).
const CinemaAudio = (() => {
  let ctx = null;
  let master = null;
  let delayNode = null;
  let delayFeedback = null;
  let delayWet = null;
  let noiseBuf = null;
  let stepTimer = 0;
  let enabled = false;
  let unlocked = false;
  let stepIdx = 0;

  // 108 BPM -> 16th-note step = 138.89ms, 4-bar loop (64 steps)
  const STEP_MS = 138.89;
  const STEP_SEC = STEP_MS / 1000;

  // Stylish upbeat jazz-electronic progression (Spider-Verse / Persona chill-groove feel):
  // Bar 0: Em9  | Bar 1: Cmaj9 | Bar 2: Am9  | Bar 3: B7#5 -> Em9
  const bars = [
    { root: 82.41,  bass: [82.41, 123.47, 164.81], chord: [164.81, 196.00, 246.94, 293.66, 369.99], hook: [587.33, 659.25, 739.99, 659.25] },
    { root: 65.41,  bass: [65.41, 98.00,  130.81], chord: [130.81, 164.81, 196.00, 246.94, 293.66], hook: [493.88, 587.33, 659.25, 493.88] },
    { root: 55.00,  bass: [55.00, 82.41,  110.00], chord: [110.00, 164.81, 196.00, 246.94, 329.63], hook: [523.25, 587.33, 659.25, 783.99] },
    { root: 61.74,  bass: [61.74, 92.50,  123.47], chord: [123.47, 155.56, 196.00, 220.00, 311.13], hook: [739.99, 659.25, 587.33, 493.88] },
  ];

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);

    // Subtle warm tape-style echo bus for Rhodes chords & melody
    delayNode = ctx.createDelay(0.6);
    delayNode.delayTime.value = STEP_SEC * 3; // dotted-eighth groove echo
    delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.26;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1700;
    delayWet = ctx.createGain();
    delayWet.gain.value = 0.28;
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(delayWet);
    delayWet.connect(master);

    // Reusable short white-noise buffer for crisp snare/hi-hat & comic tape rip
    const len = Math.floor(ctx.sampleRate * 0.25);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function playKick(t, accent = 1) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(142, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.085);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.26 * accent, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  function playSnare(t, vol = 0.11) {
    // Crisp bandpass noise snap
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2100;
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 0.13);

    // Subtle rim body
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(135, t + 0.045);
    og.gain.setValueAtTime(vol * 0.55, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(og);
    og.connect(master);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  function playHat(t, vol = 0.032, open = false) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7800;
    const g = ctx.createGain();
    const dur = open ? 0.11 : 0.032;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function playBass(t, freq, dur = 0.24) {
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    sub.frequency.setValueAtTime(freq, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(190, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp);
    sub.connect(lp);
    lp.connect(g);
    g.connect(master);
    osc.start(t);
    sub.start(t);
    osc.stop(t + dur + 0.02);
    sub.stop(t + dur + 0.02);
  }

  function playRhodesStab(t, notes, dur = 0.72, vol = 0.032) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2100, t);
    lp.frequency.exponentialRampToValueAtTime(780, t + dur);
    lp.connect(master);
    lp.connect(delayNode);

    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.detune.setValueAtTime((idx - 2) * 3, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.016);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    });
  }

  function playPluck(t, freq, vol = 0.042) {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2600, t);
    lp.frequency.exponentialRampToValueAtTime(650, t + 0.28);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(lp);
    lp.connect(g);
    g.connect(master);
    g.connect(delayNode);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  function tickStep() {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const barNum = Math.floor(stepIdx / 16) % bars.length;
    const s = stepIdx % 16;
    const bar = bars[barNum];
    // Slight hip-hop swing on odd 16th steps
    const swing = (s % 2 === 1) ? 0.014 : 0;
    const t = ctx.currentTime + 0.025 + swing;

    // Drum groove: warm boom-bap / lo-fi funk pocket
    if (s === 0 || s === 10 || (barNum % 2 === 1 && s === 7)) playKick(t, s === 0 ? 1 : 0.78);
    if (s === 4 || s === 12) playSnare(t, 0.095);
    if (s % 2 === 0) playHat(t, s % 4 === 2 ? 0.036 : 0.022, s === 14);
    else if (s === 3 || s === 11) playHat(t, 0.014, false);

    // Syncopated warm bassline
    if (s === 0) playBass(t, bar.bass[0], 0.34);
    else if (s === 6) playBass(t, bar.bass[1], 0.2);
    else if (s === 10) playBass(t, bar.bass[2], 0.24);
    else if (s === 14 && barNum === 3) playBass(t, bar.bass[1] * 1.12, 0.18);

    // Warm Rhodes chord stabs (offbeat bounce!)
    if (s === 0) playRhodesStab(t, bar.chord, 0.85, 0.032);
    else if (s === 6) playRhodesStab(t, bar.chord.slice(1), 0.36, 0.022);
    else if (s === 12) playRhodesStab(t, bar.chord.slice(1), 0.45, 0.02);

    // Catchy subtle pentatonic pluck hook on alternating bars
    if (s === 2) playPluck(t, bar.hook[0], 0.034);
    else if (s === 8) playPluck(t, bar.hook[1], 0.038);
    else if (s === 11 && barNum % 2 === 0) playPluck(t, bar.hook[2], 0.032);
    else if (s === 14 && barNum % 2 === 1) playPluck(t, bar.hook[3], 0.036);

    stepIdx = (stepIdx + 1) % (bars.length * 16);
  }

  function startLoop() {
    clearInterval(stepTimer);
    tickStep();
    stepTimer = setInterval(tickStep, STEP_MS);
  }

  function start() {
    const c = ensure();
    if (!c) return false;
    unlocked = true;
    enabled = true;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const now = c.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
    master.gain.linearRampToValueAtTime(0.68, now + 0.35);
    startLoop();
    chime('start');
    return true;
  }

  function setEnabled(next) {
    if (next) return start();
    enabled = false;
    clearInterval(stepTimer);
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    }
    return false;
  }

  function toggle() {
    return setEnabled(!enabled);
  }

  function tone(freq, dur, vol, type = 'sine', delay = 0, slideTo = 0) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function chime(kind) {
    if (!enabled || !unlocked || !ctx || ctx.state !== 'running') return;
    if (kind === 'start') {
      tone(329.63, 0.22, 0.07, 'triangle', 0);
      tone(493.88, 0.26, 0.07, 'triangle', 0.055);
      tone(659.25, 0.38, 0.08, 'sine', 0.11);
      tone(987.77, 0.5, 0.06, 'sine', 0.165);
    } else if (kind === 'step') {
      tone(360, 0.09, 0.032, 'triangle', 0, 520);
    } else if (kind === 'tick') {
      tone(820, 0.04, 0.03, 'triangle', 0);
    } else if (kind === 'reveal') {
      tone(392.0, 0.32, 0.075, 'triangle', 0);
      tone(587.33, 0.36, 0.075, 'triangle', 0.05);
      tone(783.99, 0.48, 0.08, 'sine', 0.1);
      tone(1174.66, 0.6, 0.06, 'sine', 0.15);
    } else if (kind === 'flip') {
      tone(480, 0.14, 0.05, 'triangle', 0, 860);
      tone(860, 0.18, 0.04, 'sine', 0.05);
    } else if (kind === 'peel') {
      // Crisp tape-tear noise sweep + bright reveal chime
      if (noiseBuf) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(900, ctx.currentTime);
        bp.frequency.exponentialRampToValueAtTime(3400, ctx.currentTime + 0.18);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.09, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
        src.connect(bp);
        bp.connect(g);
        g.connect(master);
        src.start(ctx.currentTime);
        src.stop(ctx.currentTime + 0.22);
      }
      tone(659.25, 0.32, 0.065, 'triangle', 0.1);
      tone(987.77, 0.42, 0.06, 'sine', 0.16);
    }
  }

  return { start, toggle, setEnabled, chime, isEnabled: () => enabled };
})();

// Real-data analytics + Marvel-Handbook Power Grid engine for Hextech Comic Issue #26 (v3 Original).
const isLive = Boolean(liveMeta && !(__embedded.demoMeta && liveMeta === __embedded.demoMeta));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const num = n => Math.round(Number(n || 0)).toLocaleString('zh-CN');
const pct = (w, g) => g ? (100 * w / g).toFixed(1) + '%' : '—';
const pctNum = (w, g) => g ? Number((100 * w / g).toFixed(1)) : 0;
const dur = s => pad(Math.floor(s / 60)) + ':' + pad(Math.floor(s % 60));
const hrs = s => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h} 小时${m ? ' ' + m + ' 分' : ''}` : `${Math.max(1, m)} 分钟`;
};
const sum = (rows, k) => rows.reduce((t, m) => t + Number(m[k] || 0), 0);
const mean = (rows, k) => rows.length ? sum(rows, k) / rows.length : 0;
const bestBy = (rows, k) => rows.reduce((b, m) => (Number(m[k] || 0) > Number(b[k] || 0) ? m : b), rows[0]);
const kdaStr = rows => ((sum(rows, 'k') + sum(rows, 'a')) / Math.max(sum(rows, 'd'), 1)).toFixed(2);
const monthIdx = m => Number(m.at.slice(5, 7)) - 1;
const weekdayIdx = m => (new Date(m.at.slice(0, 10)).getUTCDay() + 6) % 7;
const hourOf = m => Number(m.at.slice(11, 13)) || 0;
const slotIdx = m => Math.floor(hourOf(m) / 4);
const dateCN = atStr => `${Number(atStr.slice(5, 7))} 月 ${Number(atStr.slice(8, 10))} 日`;
const lookup = (kind, id) => catalog[kind]?.[id] || {id, name: '#' + id, key: '', tier: ''};

function timeOfDay(hhmm) {
  const h = Number(String(hhmm || '00').slice(0, 2));
  if (h < 6) return '凌晨';
  if (h < 9) return '清晨';
  if (h < 12) return '上午';
  if (h < 14) return '中午';
  if (h < 18) return '下午';
  if (h < 23) return '晚上';
  return '深夜';
}

function group(rows) {
  const wins = sum(rows, 'win');
  return {rows, games: rows.length, wins, losses: rows.length - wins, rate: pct(wins, rows.length), rateNum: pctNum(wins, rows.length)};
}

function rankBy(rows, field, kind) {
  const map = new Map();
  for (const m of rows) {
    for (const id of new Set([].concat(m[field] || []))) {
      if (id === null || id === undefined || id === '') continue;
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(m);
    }
  }
  return Array.from(map, ([id, list]) => ({
    ...group(list),
    ...(kind ? lookup(kind, id) : {name: String(id), key: ''})
  })).sort((a, b) => b.games - a.games || b.wins - a.wins || String(a.id ?? a.name).localeCompare(String(b.id ?? b.name)));
}

const NON_CORE_RE = /魄罗|之靴|胫甲|板靴|鞋|合剂|药水|饮品|守卫|眼石|药剂/;
const isCoreItem = id => {
  const numId = Number(id);
  if (!numId || numId === 2052) return false;
  const meta = catalog.item?.[numId];
  if (meta) return Boolean(meta.core) && !NON_CORE_RE.test(meta.name || '');
  return false;
};
const isVisibleLoadoutItem = isCoreItem;

function rankCoreItems(rows) {
  const map = new Map();
  for (const m of rows) {
    for (const id of new Set((m.items || []).filter(isCoreItem))) {
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(m);
    }
  }
  return Array.from(map, ([id, list]) => ({
    ...group(list),
    ...lookup('item', id)
  })).sort((a, b) => b.games - a.games || b.wins - a.wins || a.id - b.id);
}

const itemRanks = rows => rankCoreItems(rows);
const heroRanks = rows => rankBy(rows, 'hero', 'champion');
const augmentRanks = rows => rankBy(rows, 'augments', 'augment');
const heroById = id => heroes.find(h => h.id === id);

// Filter out < 4-minute remakes / anti-cheat aborts (matches member_rankings.go duration_seconds >= 240; fallback if all matches < 240s)
const _validMatches = matches.filter(m => Number(m.seconds || 0) >= 240);
if (_validMatches.length > 0) matches = _validMatches;

const all = group(matches);
const heroes = heroRanks(matches);
const totalChampionPool = Number(__embedded.totalChampions) || Object.keys(catalog.champion || {}).length || 173;
const equipment = itemRanks(matches);
const cards = augmentRanks(matches);
const favoriteAug = cards[0] || {id: 0, name: '暂无强化', games: 0, wins: 0, rate: '—', rateNum: 0, tier: '', key: ''};
const augMin = cards.some(c => c.games >= 5) ? 5 : (cards.some(c => c.games >= 3) ? 3 : 1);
const aceAug = cards.filter(c => c.games >= augMin).sort((a, b) => b.rateNum - a.rateNum || b.games - a.games)[0] || favoriteAug;
const partners = rankBy(matches, 'squad');
const totalSeconds = sum(matches, 'seconds');
const totalHours = Math.max(1, Math.round(totalSeconds / 3600));

// Daily activity
const dayMap = new Map();
for (const m of matches) {
  const key = m.at.slice(0, 10);
  dayMap.set(key, (dayMap.get(key) || 0) + 1);
}
const activeDays = dayMap.size;
let peakDayKey = matches[0].at.slice(0, 10), peakDayGames = 0;
for (const [k, cnt] of dayMap.entries()) {
  if (cnt > peakDayGames) { peakDayGames = cnt; peakDayKey = k; }
}
const peakDayCN = dateCN(peakDayKey);

// Single-pass bucketing for months, 4-hour time slots, 24-hour clock, and weekdays (3x faster on 1,000+ match accounts!)
const monthBuckets = Array.from({length: 12}, () => []);
const slotBuckets = Array.from({length: 6}, () => []);
const weekdayBuckets = Array.from({length: 7}, () => []);
const hourCounts = Array(24).fill(0);
for (const m of matches) {
  const mi = monthIdx(m);
  if (mi >= 0 && mi < 12) monthBuckets[mi].push(m);
  const si = slotIdx(m);
  if (si >= 0 && si < 6) slotBuckets[si].push(m);
  const wi = weekdayIdx(m);
  if (wi >= 0 && wi < 7) weekdayBuckets[wi].push(m);
  const hi = hourOf(m);
  if (hi >= 0 && hi < 24) hourCounts[hi]++;
}
const maxHourCount = Math.max(1, ...hourCounts);
const months = monthBuckets.map((rows, idx) => ({index: idx, label: `${idx + 1}月`, ...group(rows), replays: 0}));

// Streaks (best win streak & worst losing streak!), 10-min instant replays, and play sessions
let curStreak = [], bestStreakRows = [];
let curLossStreak = 0, worstStreak = 0;
let sessionEndWins = 0, sessionEndLosses = 0;
for (let i = 0; i < matches.length; i++) {
  const m = matches[i];
  if (m.win) {
    curStreak.push(m);
    if (curStreak.length > bestStreakRows.length) bestStreakRows = curStreak.slice();
    curLossStreak = 0;
  } else {
    curStreak = [];
    curLossStreak++;
    if (curLossStreak > worstStreak) worstStreak = curLossStreak;
  }
  if (i > 0) {
    const prev = matches[i - 1];
    const pause = (Date.parse(m.at) - Date.parse(prev.at)) / 1000 - prev.seconds;
    if (pause >= 0 && pause <= 600) months[monthIdx(m)].replays++;
    if (pause > 2700) { if (prev.win) sessionEndWins++; else sessionEndLosses++; }
  }
}
if (matches.length) { if (matches[matches.length - 1].win) sessionEndWins++; else sessionEndLosses++; }
const sessionTotal = Math.max(1, sessionEndWins + sessionEndLosses);
const leaveWinPct = Math.round(100 * sessionEndWins / sessionTotal);
const bestStreak = bestStreakRows.length;
const replayCount = sum(months, 'replays');
const peakMonth = months.reduce((b, x) => x.games > b.games ? x : b, months[0]);

// Time horizons & late night
const slotDefs = [
  {label: '00–04', tag: '午夜'},
  {label: '04–08', tag: '破晓'},
  {label: '08–12', tag: '上午'},
  {label: '12–16', tag: '午后'},
  {label: '16–20', tag: '黄昏'},
  {label: '20–24', tag: '夜场'},
];
const slots = slotDefs.map((d, i) => ({...d, ...group(slotBuckets[i])}));
const topSlot = bestBy(slots, 'games');
const nightGames = slots[0].games + slots[5].games;
const nightRatio = Math.round(100 * nightGames / Math.max(1, all.games));
const afterMidnightGames = matches.filter(m => hourOf(m) < 6).length;

function lateScore(m) {
  const h = hourOf(m);
  const min = Number(m.at.slice(14, 16)) || 0;
  return (h < 6 ? h + 24 : h) * 60 + min;
}
const midnightMatch = matches.reduce((best, m) => lateScore(m) > lateScore(best) ? m : best, matches[0]);
const midnight = {
  ...midnightMatch, day: dateCN(midnightMatch.at), time: midnightMatch.at.slice(11, 16),
  tod: timeOfDay(midnightMatch.at.slice(11, 16)), heroObj: lookup('champion', midnightMatch.hero)
};

const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((label, i) => ({
  label, ...group(weekdayBuckets[i])
}));
const topWeekday = bestBy(weekdays, 'games');

// Tryhard losses vs Carried wins
const tryhardRows = matches.filter(m => !m.win && (m.dmg_rank ? m.dmg_rank === 1 : m.share >= 27));
const carriedRows = matches.filter(m => m.win && (m.dmg_rank ? m.dmg_rank === 5 : (m.share > 0 && m.share <= 14)));
const worstTryhard = tryhardRows.length ? bestBy(tryhardRows, 'damage') : null;
const worstTryhardHero = worstTryhard ? lookup('champion', worstTryhard.hero) : null;
const topCarried = carriedRows.length ? bestBy(carriedRows, 'seconds') : null;
const carriedHero = topCarried ? lookup('champion', topCarried.hero) : null;

// Longest & shortest real matches (remakes < 240s already filtered!)
const longestMatch = bestBy(matches, 'seconds');
const longestHero = lookup('champion', longestMatch.hero);
const winMatches = matches.filter(m => m.win);
const shortestPool = winMatches.length ? winMatches : matches;
const shortestMatch = shortestPool.reduce((b, m) => (Number(m.seconds || 0) < Number(b.seconds || 0) ? m : b), shortestPool[0]);
const shortestHero = lookup('champion', shortestMatch.hero);
const tempoBlitz = {
  ...shortestMatch, day: dateCN(shortestMatch.at), duration: dur(shortestMatch.seconds), heroObj: shortestHero
};
const tempoMarathon = {
  ...longestMatch, day: dateCN(longestMatch.at), duration: dur(longestMatch.seconds), heroObj: longestHero
};

// Ace hero (highest winrate with enough sample) & Worst winrate hero (for Win/Loss screen art)
const aceMin = heroes.some(h => h.games >= 10) ? 10 : (heroes.some(h => h.games >= 5) ? 5 : 1);
const aceHero = heroes.filter(h => h.games >= aceMin).sort((a, b) => b.rateNum - a.rateNum || b.games - a.games)[0] || heroes[0];
const worstLossHero = heroes.filter(h => h.games >= aceMin && h.id !== aceHero.id).sort((a, b) => a.rateNum - b.rateNum || b.losses - a.losses)[0]
  || heroes.find(h => h.id !== aceHero.id) || heroes[0];

// Data-driven opening trio for Screen 01 (skips #1 when >= 4 heroes so #1 stays unspoiled until Screen 05)
const gamesTrioHeroes = heroes.length >= 4 ? heroes.slice(1, 4) : heroes.slice(0, 3);

// Top 3 nemesis enemies
const enemyMap = new Map();
for (const m of matches) {
  for (const eid of new Set(m.enemies || [])) {
    if (!eid) continue;
    if (!enemyMap.has(eid)) enemyMap.set(eid, {id: eid, games: 0, wins: 0});
    const rec = enemyMap.get(eid);
    rec.games++;
    if (m.win) rec.wins++;
  }
}
const enemyList = Array.from(enemyMap.values(), e => ({
  ...e, ...lookup('champion', e.id), rate: pct(e.wins, e.games), rateNum: pctNum(e.wins, e.games)
}));
const enemyMin = enemyList.filter(e => e.games >= 8).length >= 3 ? 8 : (enemyList.filter(e => e.games >= 4).length >= 3 ? 4 : 1);
const topNemesis = enemyList.filter(e => e.games >= enemyMin).sort((a, b) => a.rateNum - b.rateNum || b.games - a.games).slice(0, 3);

// Combat peaks
const bigNight = bestBy(matches, 'damage');
const peakEnd = new Date(Date.parse(bigNight.at) + (bigNight.seconds + 8 * 3600) * 1000).toISOString().slice(11, 16);
const peakHero = lookup('champion', bigNight.hero);
const peak = {
  ...bigNight, day: dateCN(bigNight.at), time: bigNight.at.slice(11, 16),
  tod: timeOfDay(bigNight.at.slice(11, 16)), end: peakEnd, endTod: timeOfDay(peakEnd),
  duration: dur(bigNight.seconds), heroObj: peakHero, kda: [bigNight.k, bigNight.d, bigNight.a]
};
const rawTaken = bestBy(matches, 'taken');
const rawHeal = bestBy(matches, 'heal');
const rawCC = bestBy(matches, 'cc');
const peakTaken = {...rawTaken, heroObj: lookup('champion', rawTaken.hero)};
const peakHeal = {...rawHeal, heroObj: lookup('champion', rawHeal.hero)};
const peakCC = {...rawCC, heroObj: lookup('champion', rawCC.hero)};
const totalHeal = sum(matches, 'heal');
const totalAllySupport = sum(matches, 'ally_heal') + sum(matches, 'ally_shield');
const totalCC = sum(matches, 'cc');
const totalKills = sum(matches, 'k');
const totalDeaths = sum(matches, 'd');
const totalAssists = sum(matches, 'a');
const rawMaxK = bestBy(matches, 'k');
const rawMaxA = bestBy(matches, 'a');
const peakKills = {...rawMaxK, day: dateCN(rawMaxK.at), heroObj: lookup('champion', rawMaxK.hero)};
const peakAssists = {...rawMaxA, day: dateCN(rawMaxA.at), heroObj: lookup('champion', rawMaxA.hero)};
const zeroDeathWinRows = matches.filter(m => m.win && Number(m.d || 0) === 0);
const zeroDeathWins = zeroDeathWinRows.length;
const minWinDeaths = winMatches.length ? Math.min(...winMatches.map(m => Number(m.d || 0))) : 0;
const zeroDeathMatch = zeroDeathWinRows.length
  ? bestBy(zeroDeathWinRows, 'damage')
  : (winMatches.length ? winMatches.reduce((b, m) => (Number(m.d || 0) < Number(b.d || 0) ? m : b), winMatches[0]) : matches[0]);
const zeroDeathHero = lookup('champion', zeroDeathMatch.hero);

// Lucky Charm vs Cursed Duo Partner (same-team repeat squadmates) + each partner's signature hero splash!
function partnerTopHero(p) {
  if (!p || !p.rows || !p.rows.length) return heroes[0];
  const counts = new Map();
  for (const m of p.rows) {
    const hid = m.squad_heroes?.[p.name];
    if (hid) counts.set(hid, (counts.get(hid) || 0) + 1);
  }
  if (counts.size) {
    let bestId = 0, bestN = -1;
    for (const [id, n] of counts.entries()) {
      if (n > bestN) { bestN = n; bestId = id; }
    }
    return lookup('champion', bestId);
  }
  const sharedHeroes = heroRanks(p.rows);
  return sharedHeroes[0] || heroes[0];
}
const luckMinGames = partners.filter(p => p.games >= 5).length >= 2 ? 5
  : (partners.filter(p => p.games >= 3).length >= 2 ? 3 : 2);
const luckPool = partners.filter(p => p.games >= luckMinGames);
const luckyPartner = luckPool.length >= 2
  ? [...luckPool].sort((a, b) => b.rateNum - a.rateNum || b.games - a.games)[0]
  : null;
const cursedPartner = luckPool.length >= 2
  ? [...luckPool].filter(p => p.name !== luckyPartner.name).sort((a, b) => a.rateNum - b.rateNum || b.games - a.games)[0]
  : null;
const luckyPartnerHero = luckyPartner ? partnerTopHero(luckyPartner) : heroes[0];
let cursedPartnerHero = cursedPartner ? partnerTopHero(cursedPartner) : (heroes[1] || heroes[0]);
if (cursedPartner && cursedPartnerHero.id === luckyPartnerHero.id) {
  const alt = heroRanks(cursedPartner.rows).find(h => h.id !== luckyPartnerHero.id) || heroes.find(h => h.id !== luckyPartnerHero.id);
  if (alt) cursedPartnerHero = alt;
}
const totalGold = sum(matches, 'gold');
function itemMeasureWord(name) {
  const s = String(name || '');
  if (/[剑刃刀斧弓枪杖锤镰矛炮弩钩叉匕]/.test(s)) return '把';
  if (/[帽盔冠]/.test(s) || /面具|面罩/.test(s)) return '顶';
  if (/[戒环印徽]/.test(s)) return '枚';
  if (/[书典卷录]/.test(s)) return '本';
  if (/拳套|手套|护手/.test(s)) return '副';
  return '件';
}
const itemBuyCount = itemObj => Math.max(1, Math.floor(totalGold / (Number(itemObj?.price) || 3400)));
const totalDamage = sum(matches, 'damage');
const avgDamage = mean(matches, 'damage');
const avgTaken = mean(matches, 'taken');
const avgShare = mean(matches, 'share');
const avgKP = mean(matches, 'participation');
const maxSelfDeaths = Math.max(0, ...matches.map(m => m.d || 0));
const pentas = matches.filter(m => m.multi >= 5).length;

// Partner & Carry/Int highlights
let partner;
if (partners.length) {
  const p0 = partners[0];
  const shared = bestBy(p0.rows, 'damage');
  const sharedEnd = new Date(Date.parse(shared.at) + (shared.seconds + 8 * 3600) * 1000).toISOString().slice(11, 16);
  const partnerHeroId = shared.squad_heroes?.[p0.name];
  partner = {
    ...p0, myHero: lookup('champion', shared.hero),
    heroObj: partnerHeroId ? lookup('champion', partnerHeroId) : null,
    heroName: partnerHeroId ? lookup('champion', partnerHeroId).name : (isLive ? '' : '蔚'),
    day: dateCN(shared.at), end: sharedEnd, endTod: timeOfDay(sharedEnd), kda: kdaStr(p0.rows)
  };
} else {
  partner = {name: '', games: 0, wins: 0, rate: '—', myHero: peakHero, heroObj: null, heroName: '', day: peak.day, end: peak.end, endTod: peak.endTod, kda: kdaStr(matches)};
}

function enrichMate(raw) {
  if (!raw || !raw.name || !raw.hero) return null;
  return {
    ...raw, heroObj: lookup('champion', raw.hero),
    myHeroObj: raw.my_hero ? lookup('champion', raw.my_hero) : peakHero,
    day: raw.at ? dateCN(raw.at) : ''
  };
}
const carryMate = enrichMate(liveMeta?.carry_mate);
const intMate = enrichMate(liveMeta?.int_mate);

// Quiz options
const quizAugments = (() => {
  if (!isLive) {
    const picked = [1, 0, 2].map(i => cards.find(c => c.id === peak.augments?.[i])).filter(Boolean);
    if (picked.length === 3 && picked.some(c => c.id === favoriteAug.id)) return picked;
  }
  const top = cards.slice(0, 3);
  return top.length === 3 ? [top[1], top[0], top[2]] : top;
})();

// ORIGINAL MARVEL-HANDBOOK 5-AXIS COMIC POWER GRID & HERO ARCHETYPE CARD
const clampScore = (v, lo = 18, hi = 99) => Math.min(hi, Math.max(lo, Math.round(v)));
const powerGrid = [
  {code: 'DMG', label: '火力输出', score: clampScore(avgShare * 3.1)},
  {code: 'TNK', label: '硬扛承伤', score: clampScore(avgTaken / 310)},
  {code: 'SYN', label: '团战粘性', score: clampScore(avgKP * 1.15)},
  {code: 'DEX', label: '英雄广度', score: clampScore((heroes.length / Math.max(1, Math.min(80, totalChampionPool))) * 100)},
  {code: 'HYP', label: '上头指数', score: clampScore((replayCount / Math.max(1, all.games)) * 145 + nightRatio * 0.45)},
];
const comicGrade = all.games >= 300 || pentas >= 2 ? 'UR' : (all.games >= 120 || all.rateNum >= 56 ? 'SSR' : 'SR');
const heroArchetype = (() => {
  if (avgShare >= 26 && avgDamage >= 17000) return {codename: 'APEX CANNON', title: '乱斗主炮手', quote: '别管对面阵容多怪，活着就是把输出表轰穿。'};
  if (nightRatio >= 50 && replayCount >= 20) return {codename: 'NIGHT STALKER', title: '午夜秒开狂魔', quote: '嘴上永远说着最后一把，手却比闹钟还诚实。'};
  if (avgTaken >= 23000 || totalCC / Math.max(1, all.games) >= 24) return {codename: 'IRON BREAKER', title: '前排开团推土机', quote: '雪球中了就不讲道理，先飞进去再和队友商量。'};
  if (partners.length && partner.games >= all.games * 0.22) return {codename: 'SQUAD CAPTAIN', title: '铁血开黑队长', quote: '输赢其次，语音里那帮损友缺一个都不够味。'};
  if (heroes.length >= 30) return {codename: 'WILD CARD', title: '全能整活大师', quote: '骰子摇出谁都能整出花活，海斗没有绝活限制。'};
  return {codename: 'HEXTECH VETERAN', title: '海斗战场老炮儿', quote: '一进局就不虚，每把都要打出自己的漫画名场面。'};
})();

const heroStamps = [];
if (bestStreak >= 3) heroStamps.push(`连胜 ${bestStreak} 场`);
if (pentas > 0) heroStamps.push(`${pentas} 次五杀`);
if (replayCount >= 10) heroStamps.push(`${replayCount} 次秒开`);
if (tryhardRows.length >= 5) heroStamps.push(`${tryhardRows.length} 场尽力局`);
if (heroes.length >= 15) heroStamps.push(`解锁 ${heroes.length} 英雄`);
if (heroStamps.length < 3) heroStamps.push(`全年 ${all.games} 局`, `胜率 ${all.rate}`);

// High-res splash resolver: ALL 173 champions use their unified classic base splash (sp_<id>)!
function heroSplashKey(heroObj) {
  if (!heroObj) return art.sp_222 ? 'sp_222' : 'cat';
  const sp = 'sp_' + heroObj.id;
  if (art[sp]) return sp;
  if (heroObj.key && art[heroObj.key]) return heroObj.key;
  return art.sp_222 ? 'sp_222' : 'cat';
}

const coverHero = (peakHero && peakHero.id !== heroes[0].id) ? peakHero : heroes[0];
const peakMonthHero = heroRanks(peakMonth.rows).find(h => h.id !== coverHero.id && h.id !== heroes[0].id)
  || (longestHero.id !== heroes[0].id ? longestHero : null)
  || heroRanks(peakMonth.rows)[0] || longestHero;

const showcaseKeys = ['arcane', 'duo'];
const heroArtPool = Array.from(new Set([
  ...showcaseKeys.filter(k => art[k]),
  ...heroes.slice(0, 14).map(h => 'sp_' + h.id).filter(k => art[k])
]));

const report = {
  year: liveMeta?.year || 2026,
  player: liveMeta?.player || '今晚不加班',
  region: liveMeta?.region || '艾欧尼亚',
  period: liveMeta?.period || '2026.01.01 – 12.28',
  games: all.games,
  wins: all.wins,
  rate: all.rate,
  augments: quizAugments
};

const state = {
  scene: 0,
  selectedMonth: peakMonth.index,
  heroIdx: 0,
  gearHero: 0,
  gearId: equipment[0]?.id || 0,
  augTier: 'all',
  augSort: 'games',
  augPage: 0,
  augId: cards[0]?.id || 0,
  revealed: new Set(),
  partnerRevealed: false,
  posterTpl: 'issue',
  posterHeroIdx: 0,
  showName: true,
  soundOn: false
};

// 16 Original 100% Flat Borderless Pop-Comic 16:9 Poster Screens (v5.4 Performance + UX)
// Lazy-hydrated images (data-src) with eager cover priority & automatic network retry!
const artImg = (key, alt = '', eager = false) => {
  const src = art[key];
  if (!src) return '';
  if (eager) return `<img src="${src}" alt="${esc(alt)}" fetchpriority="high" decoding="async" draggable="false">`;
  return `<img data-src="${src}" alt="${esc(alt)}" decoding="async" draggable="false">`;
};

function barcodeSvg() {
  const widths = [3, 1, 2, 1, 4, 1, 1, 2, 3, 1, 2, 2, 1, 3, 1, 1, 4, 2, 1, 2, 1, 3, 2, 1, 3];
  let x = 2;
  const rects = widths.map((w, i) => {
    const r = i % 2 === 0 ? `<rect x="${x}" y="2" width="${w * 1.6}" height="24" fill="currentColor"/>` : '';
    x += w * 1.8;
    return r;
  }).join('');
  return `<svg class="comic-barcode" viewBox="0 0 ${Math.ceil(x + 2)} 34" aria-hidden="true">${rects}<text x="2" y="33" font-size="6.8" font-family="monospace" fill="currentColor">2026-HAIDOU-026</text></svg>`;
}

// 00: COVER — Pure Black Left + Player's Real Cover Hero Right + Giant 2026 + Kinetic Launch CTA
function s00Cover() {
  const coverArt = heroSplashKey(coverHero, 'cat', 'cat');
  return `<section class="scene s-cover is-active is-seen" data-scene="0">
    <div class="cover-right-art">${artImg(coverArt, coverHero.name, true)}</div>
    <div class="cover-slash-accent" aria-hidden="true"></div>
    <div class="cover-dots" aria-hidden="true"></div>
    <div class="pad cover-grid">
      <div class="cover-left">
        <div class="cover-year anim-slam" style="--d:40ms">${report.year}</div>
        <div class="cover-kicker anim" style="--d:100ms"><span class="sfx-flat is-red">POW!</span><span>海斗数据 · 美漫年度特刊</span></div>
        <h1 class="cover-cn anim-slam" style="--d:140ms">再来一局<span>!</span></h1>
        <p class="cover-sub anim" style="--d:210ms">“说好赢一把就睡，结果在海克斯大乱斗打了一整年。”</p>
        <div class="cover-who anim" style="--d:260ms"><b>@${esc(report.player)}</b><span>${esc(report.region)} · ${esc(report.period)}</span></div>
        <div class="cover-btns anim" style="--d:320ms">
          <button class="flat-btn is-lime cover-launch-btn" data-start><span>开启 2026 年度报告</span><em aria-hidden="true">→</em></button>
          <button class="flat-btn is-dark-alt" data-jump-end>直达高清海报</button>
        </div>
        <div class="scroll-cue anim" id="scroll-cue" style="--d:380ms">↓ 点击上方开启，或向下滚动浏览全部 19 幕</div>
      </div>
    </div>
  </section>`;
}

// 01: TOTAL GAMES — Paper Left + Player's Real Hero Strip Montage Right + Volt Lime Diagonal Floor (ZERO #1 spoilers!)
function s01Games() {
  // Mobile-only recent match mosaic wall (bright = win, dim = loss; up to 66 tiles = 11x6)
  const wallMatches = matches.slice(-66).reverse();
  const wallTiles = wallMatches.map(m => {
    const h = lookup('champion', m.hero);
    const src = h.key && art[h.key] ? artImg(h.key, '') : '';
    return `<i class="mmw-tile ${m.win ? 'is-win' : 'is-loss'}">${src}</i>`;
  }).join('');
  return `<section class="scene s-games" data-scene="1">
    <div class="mob-only mob-match-wall" aria-hidden="true">${wallTiles}</div>
    <div class="games-hero-trio" style="--cols:${gamesTrioHeroes.length}" aria-hidden="true">
      ${gamesTrioHeroes.map(h => `<div class="gt-strip">${artImg(heroSplashKey(h, 'cat', 'star'), h.name)}</div>`).join('')}
    </div>
    <div class="games-lime-slab" aria-hidden="true"></div>
    <div class="games-dots" aria-hidden="true"></div>
    <div class="pad games-layout">
      <div class="flat-label is-dark anim" style="--d:40ms">01 // 2026 总出场</div>
      <div class="games-hero anim-slam" style="--d:90ms">
        <span class="mono-giant" data-count="${all.games}">0</span>
        <span class="mono-unit">局</span>
      </div>
      <div class="games-foot anim" style="--d:190ms">
        <p class="mega-copy is-ink"><span class="mob-only">亮格是赢，暗格是输 · </span>今年有 <b>${activeDays} 天</b>来海克斯大乱斗报到，其中 <b>${replayCount} 次</b>打完一局，不到 10 分钟又开了下一把。</p>
      </div>
    </div>
  </section>`;
}

// 02: HOURS & 12-MONTH PULSE — Pure Black + Player's Peak-Month / Longest-Game Hero Cutout + Crisp Flat 12-Month Bars
function s02Hours() {
  const maxM = Math.max(1, ...months.map(m => m.games));
  const sel = months[state.selectedMonth] || peakMonth;
  const hoursArt = heroSplashKey(peakMonthHero, 'cat', 'star');
  return `<section class="scene s-hours" data-scene="2">
    <div class="hours-art-cut" aria-hidden="true">${artImg(hoursArt, peakMonthHero.name)}</div>
    <div class="pad hours-layout">
      <div class="hours-top anim-slam" style="--d:50ms">
        <div class="hours-num-wrap">
          <span class="mono-giant is-white" data-count="${totalHours}">0</span>
          <span class="mono-unit is-lime">小时</span>
        </div>
        <div class="hours-side">
          <span class="flat-label is-lime">02 // 乱斗耗时与月度走势</span>
          <p class="mega-copy"><b>${peakMonth.label}</b>打得最上头（${peakMonth.games} 局），最肝单日 <b>${peakDayCN}</b> 一天干了 <b>${peakDayGames} 局</b>。</p>
          <div class="month-readout" id="dossier-month-detail">
            <b>${sel.label}</b> · ${sel.games ? `${sel.games} 局（${sel.wins} 胜 · 胜率 ${sel.rate}）` : '本月戒网成功'} · 秒开 ${sel.replays} 次
          </div>
        </div>
      </div>

      <div class="flat-12-bars anim" style="--d:170ms">
        ${months.map((m, i) => {
          const h = m.games ? Math.max(10, Math.round(100 * m.games / maxM)) : 3;
          return `<button class="f12-col ${i === state.selectedMonth ? 'is-active' : ''} ${m === peakMonth ? 'is-peak' : ''}" data-month="${i}" style="--i:${i}">
            <span class="f12-val">${m.games || ''}</span>
            <span class="f12-track"><span class="f12-bar" style="height:${h}%"></span></span>
            <span class="f12-mo">${i + 1}月</span>
          </button>`;
        }).join('')}
      </div>
    </div>
  </section>`;
}

// 03: WIN / LOSS DIAGONAL SLASH — Player's Ace Winrate Hero (Lime) vs Player's Toughest Loss Hero (Black) + Exact-Angle Crimson Ribbon
function s03WinLoss() {
  const winArt = heroSplashKey(aceHero, 'cat', 'star');
  const lossObj = worstTryhardHero || worstLossHero;
  const lossArt = heroSplashKey(lossObj, 'cat', 'night');
  return `<section class="scene s-winloss" data-scene="3">
    <div class="wl-win-art" aria-hidden="true"><div class="wl-win-frame">${artImg(winArt, aceHero.name)}</div></div>
    <div class="wl-black-half" aria-hidden="true">
      <div class="wl-loss-art"><div class="wl-loss-frame">${artImg(lossArt, lossObj.name)}</div></div>
    </div>
    <div class="wl-slash-ribbon" aria-hidden="true">
      <span class="wl-ribbon-full">WIN RATE ${all.rate} // 最长 ${bestStreak} 连胜${worstStreak >= 2 ? ` · 最长 ${worstStreak} 连跪` : ''} // KDA ${kdaStr(matches)}</span>
      <span class="wl-ribbon-mob">WIN RATE ${all.rate} // 最长 ${bestStreak} 连胜${worstStreak >= 2 ? ` · ${worstStreak} 连跪` : ''}</span>
    </div>
    <div class="pad wl-layout">
      <div class="wl-wins anim-slam" style="--d:60ms">
        <span class="flat-label is-dark">03 // 全年胜负</span>
        <div class="wl-big is-ink"><strong data-count="${all.wins}">0</strong><b>胜</b></div>
      </div>
      <div class="wl-losses anim-slam" style="--d:160ms">
        <div class="wl-big is-white"><strong data-count="${all.losses}">0</strong><b>负</b></div>
        <p class="wl-note">手感最烫连赢 <b>${bestStreak} 局</b>${worstStreak >= 2 ? `，最头铁连跪 <b>${worstStreak} 局</b>还不肯睡` : ''}，场均 KDA <b>${kdaStr(matches)}</b>。</p>
      </div>
    </div>
  </section>`;
}

// 04: MIDNIGHT LATE SHIFT — Pure Black Left + Hard-Cut High-Contrast Midnight Hero Splash Right + Mobile 24h Radar Clock
function renderMobileClockDial() {
  const lateHour = Number(midnight.time.slice(0, 2)) || 0;
  const cx = 160, cy = 160, rIn = 84;
  const bars = hourCounts.map((cnt, h) => {
    const angle = (h * 15 - 90) * Math.PI / 180;
    const ratio = cnt ? Math.max(0.18, cnt / maxHourCount) : 0.08;
    const len = 10 + ratio * 46;
    const x1 = cx + Math.cos(angle) * rIn;
    const y1 = cy + Math.sin(angle) * rIn;
    const x2 = cx + Math.cos(angle) * (rIn + len);
    const y2 = cy + Math.sin(angle) * (rIn + len);
    const isLate = h === lateHour;
    const isNight = h < 6 || h >= 22;
    const stroke = isLate ? '#ff2a5f' : (cnt > 0 ? (isNight ? '#ccff00' : '#ffe135') : 'rgba(245,241,230,0.18)');
    const sw = isLate ? 11 : 8;
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="butt"/>`;
  }).join('');
  return `<div class="mob-only mob-clock-wrap anim-slam" style="--d:90ms">
    <svg class="mob-clock-svg" viewBox="0 0 320 320" aria-hidden="true">
      <circle cx="160" cy="160" r="80" fill="#08080b" stroke="rgba(204,255,0,0.35)" stroke-width="2" stroke-dasharray="6 5"/>
      ${bars}
      <text x="160" y="18" text-anchor="middle" fill="#ccff00" font-size="13" font-weight="900">0点</text>
      <text x="304" y="165" text-anchor="middle" fill="rgba(245,241,230,0.72)" font-size="12" font-weight="800">6点</text>
      <text x="160" y="312" text-anchor="middle" fill="rgba(245,241,230,0.72)" font-size="12" font-weight="800">12点</text>
      <text x="18" y="165" text-anchor="middle" fill="rgba(245,241,230,0.72)" font-size="12" font-weight="800">18点</text>
    </svg>
    <div class="mob-clock-center">
      <b>${midnight.time}</b>
      <span>${midnight.tod} · ${esc(midnight.heroObj.name)}</span>
    </div>
  </div>`;
}

function s04Midnight() {
  const nightSplash = heroSplashKey(midnight.heroObj, 'night', 'night');
  return `<section class="scene s-midnight" data-scene="4">
    <div class="mid-right-art">${artImg(nightSplash, midnight.heroObj.name)}</div>
    <div class="pad mid-layout">
      <div class="mid-left">
        <div class="mid-top-row anim" style="--d:50ms">
          <span class="sfx-flat is-red">LATE SHIFT!</span>
          <span class="flat-label is-yellow">${midnight.day}${midnight.tod}</span>
        </div>
        ${renderMobileClockDial()}
        <div class="mid-giant-time anim-slam" style="--d:100ms">${midnight.time}</div>
        <p class="mega-copy anim" style="--d:170ms">今年最晚的一局，你用 <b>${esc(midnight.heroObj.name)}</b> 打到 ${midnight.tod} ${midnight.time}${midnight.win ? '，还稳稳赢了' : '，虽败犹荣'}。${afterMidnightGames > 0 ? `零点到六点共出战 <b>${afterMidnightGames} 局</b>。` : '今年作息克制，很少通宵。'}</p>
        <div class="mid-leave anim" style="--d:240ms">
          <div class="mid-leave-head">
            <span>下线前最后一把</span>
            <b>${leaveWinPct}% 赢着下线</b>
            <small>${topWeekday.label}最爱开（${topWeekday.games}局） · 主场${topSlot.tag}</small>
          </div>
          <div class="mid-leave-bar">
            <div class="mlb-w" style="width:${leaveWinPct}%">赢走 ${sessionEndWins}</div>
            <div class="mlb-l" style="width:${100 - leaveWinPct}%">输走 ${sessionEndLosses}</div>
          </div>
        </div>
        <div class="story-cue anim" style="--d:300ms">下一幕 · 揭晓你的 2026 年度本命主角 ↓</div>
      </div>
    </div>
  </section>`;
}

// 05: PROTAGONIST REVEAL — Guided Suspense Teaser -> Comic Roulette -> Bright Hero + Top 5 Cast
function s05Protagonist() {
  const focus = heroes[state.heroIdx] || heroes[0];
  const topH = heroes[0];
  const sp = heroSplashKey(focus, 'cat', 'battle');
  const unlocked = state.revealed.has('hero');
  return `<section class="scene s-protag ${unlocked ? 'is-unveiled' : ''}" data-scene="5">
    <div class="suspense-veil ${unlocked ? 'done' : ''}" id="hero-veil">
      <span class="flat-label is-lime">05 // 悬念揭晓 · 年度本命主角</span>
      <h3 class="sv-title">今年你点亮了 <b>${heroes.length}</b> 位英雄</h3>
      <p class="sv-clue">但有一位你整整选了 <b>${topH.games} 局</b>，胜率打出 <b>${topH.rate}</b>——还记得是谁吗？</p>
      <button type="button" class="flat-btn is-lime sv-btn" data-reveal="hero">揭晓 2026 年度本命 →</button>
    </div>
    <div class="roulette-veil done" id="hero-roulette">
      <div class="roulette-box"><img id="roulette-img" data-src="${art[heroes[0].key] || art.cat}" alt="" decoding="async"></div>
      <div class="roulette-label">LOCKING MAIN CAST…</div>
    </div>
    <div class="protag-left-art" id="hero-backdrop">${artImg(sp, focus.name)}</div>

    <div class="pad protag-layout">
      <div class="protag-right">
        <span class="flat-label is-lime anim" style="--d:50ms">05 // 2026 年度本命主角</span>
        <div class="protag-code anim" style="--d:90ms" id="hero-code">MAIN CAST · ${esc((focus.key || 'MVP').toUpperCase())}</div>
        <h2 class="protag-name anim-slam" style="--d:120ms" id="hero-name">${esc(focus.name)}</h2>
        <div class="protag-big-stat anim" style="--d:180ms" id="hero-medal">
          <strong>${focus.games} 局</strong>
          <span>胜率 <b>${focus.rate}</b> · ${focus.wins} 胜 · KDA ${kdaStr(focus.rows)}</span>
        </div>
        <div class="protag-strip anim" style="--d:240ms">
          ${heroes.slice(0, 5).map((h, i) => `<button class="ps-btn ${i === state.heroIdx ? 'active' : ''}" data-pick-hero="${i}" style="--i:${i}">
            ${artImg(h.key, h.name)}
            <b>${esc(h.name)}</b>
            <span>${h.games} 局</span>
          </button>`).join('')}
        </div>
      </div>
    </div>
  </section>`;
}

// 06: HERO POOL & TOP CAST — Crisp Pure Paper + Giant Pool Number + Flat Edge-to-Edge Ranking
function s06Pool() {
  return `<section class="scene s-pool" data-scene="6">
    <div class="pad pool-layout">
      <div class="pool-left anim-slam" style="--d:60ms">
        <span class="flat-label is-dark">06 // 英雄池与常玩榜</span>
        <div class="pool-giant"><strong>${heroes.length}</strong><span>/ ${totalChampionPool}</span></div>
        <p class="mega-copy is-ink">今年一共点亮 <b>${heroes.length} 位英雄</b>，还有 ${Math.max(0, totalChampionPool - heroes.length)} 位等着下次随机到。</p>
        <div class="ace-flat">
          <div class="ace-splash">${artImg(heroSplashKey(aceHero), aceHero.name)}</div>
          <div class="ace-meta-row">
            <span class="sfx-flat is-red is-sm">ACE 胜率王牌</span>
            <div class="ace-flat-row">
              ${artImg(aceHero.key, aceHero.name)}
              <div><b>${esc(aceHero.name)}</b><span>${aceHero.games} 局 ${aceHero.wins} 胜 · <strong>${aceHero.rate}</strong></span></div>
            </div>
          </div>
        </div>
        <div class="story-cue is-paper">下一幕 · 引爆今年最高伤害名场面 ↓</div>
      </div>

      <div class="pool-right anim" style="--d:160ms">
        <div class="flat-rank-list">
          ${heroes.slice(0, 7).map((h, i) => `<div class="fr-row ${i === 0 ? 'is-top' : ''}" style="--i:${i}">
            <i>0${i + 1}</i>
            ${artImg(h.key, h.name)}
            <b>${esc(h.name)}</b>
            <span>${h.games} 局</span>
            <strong>${h.rate}</strong>
          </div>`).join('')}
        </div>
      </div>
    </div>
  </section>`;
}

// 07: PEAK DAMAGE — Guided Suspense Teaser -> Bright Crisp Full-Color Hero Top + Solid Black Bottom
function s07PeakDamage() {
  const peakArt = heroSplashKey(peakHero);
  const peakVisibleItems = (peak.items || []).filter(isVisibleLoadoutItem);
  const unlocked = state.revealed.has('peak');
  return `<section class="scene s-peak ${unlocked ? 'is-unveiled' : ''}" data-scene="7">
    <div class="suspense-veil ${unlocked ? 'done' : ''}" id="peak-veil">
      <span class="flat-label is-yellow">07 // 悬念揭晓 · 最高伤害之夜</span>
      <h3 class="sv-title">${peak.day} · 激战 <b>${peak.duration}</b></h3>
      <p class="sv-clue">这一把你打出了 <b>${peak.kda.join(' / ')}</b>，独自包办全队 <b>${peak.share}%</b> 输出——</p>
      <button type="button" class="flat-btn is-lime sv-btn" data-reveal="peak">引爆最高伤害名场面 →</button>
    </div>
    <div class="peak-top-art">
      ${artImg(peakArt, peakHero.name)}
      <div class="peak-seam-bar" aria-hidden="true"></div>
    </div>
    <div class="pad peak-layout">
      <div class="peak-bottom">
        <div class="peak-sfx-row anim" style="--d:60ms">
          <span class="sfx-flat is-lime-sfx">KRA-KOOM!</span>
          <span class="flat-label is-yellow">07 // 你的单局最高伤害 · ${peak.day}</span>
        </div>
        <div class="peak-num-row anim-slam" style="--d:110ms">
          <strong data-count="${peak.damage}">0</strong>
          <div class="peak-meta">
            <b>${esc(peakHero.name)} · ${peak.kda.join(' / ')}</b>
            <span>占全队输出 <em>${peak.share}%</em> · 耗时 ${peak.duration}${peak.win ? ' · 直接轰穿防线取胜' : ' · 虽败但打出统治爆发'}</span>
          </div>
        </div>
        <div class="peak-loadout anim" style="--d:190ms">
          ${peakVisibleItems.map((id, idx) => { const o = lookup('item', id); return o.key ? `<span class="pk-ico" style="--i:${idx}" title="${esc(o.name)}">${artImg(o.key, o.name)}</span>` : ''; }).join('')}
          ${(peak.augments || []).filter(id => lookup('augment', id).key).slice(0, 4).map((id, idx) => { const o = lookup('augment', id); return `<span class="pk-ico is-aug" style="--i:${peakVisibleItems.length + idx}" title="${esc(o.name)}">${artImg(o.key, o.name)}</span>`; }).join('')}
        </div>
      </div>
    </div>
  </section>`;
}

// 08: LIGHTNING SPLIT — Full-Height Comic Lightning Splitting Player's Real Tryhard Hero (Crimson) vs Carried Hero (Lime)!
function s08Duel() {
  const thHero = worstTryhardHero || worstLossHero;
  const carryObj = carriedHero || aceHero;
  return `<section class="scene s-duel" data-scene="8">
    <div class="duel-left-solid" aria-hidden="true">${artImg(heroSplashKey(thHero, 'cat', 'night'), thHero.name)}</div>
    <div class="duel-right-solid" aria-hidden="true">${artImg(heroSplashKey(carryObj, 'cat', 'star'), carryObj.name)}</div>
    <svg class="duel-bolt-svg" viewBox="0 0 140 900" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="96,0 14,420 66,420 20,900 126,360 72,360" fill="#08080b"/>
      <polygon points="92,0 24,412 72,412 28,900 116,368 68,368" fill="#ffe135"/>
    </svg>
    <svg class="mob-only mob-duel-bolt" viewBox="0 0 400 44" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="0,24 148,4 138,22 258,2 246,24 400,14 400,30 232,40 242,20 124,42 134,22 0,34" fill="#08080b"/>
      <polygon points="0,26 144,9 135,24 254,7 243,25 400,18 400,26 236,35 245,19 128,36 137,21 0,31" fill="#ffe135"/>
    </svg>
    <div class="pad duel-grid">
      <div class="duel-col is-left anim-slam" style="--d:60ms">
        <span class="flat-label is-dark">08 // 输出第 1 仍输</span>
        <div class="duel-huge is-white" data-count="${tryhardRows.length}">0</div>
        <div class="duel-tag is-white">尽力局</div>
        <p class="duel-copy is-white">${worstTryhard ? `最冤一局：${dateCN(worstTryhard.at)} <b>${esc(thHero.name)}</b> 打了 <b>${num(worstTryhard.damage)}</b> 伤害（${worstTryhard.k}/${worstTryhard.d}/${worstTryhard.a}），还是没守住。` : '今年顺风局居多，没怎么白打工。'}</p>
      </div>
      <div class="duel-col is-right anim-slam" style="--d:150ms">
        <span class="flat-label is-dark">输出垫底照赢</span>
        <div class="duel-huge is-ink" data-count="${carriedRows.length}">0</div>
        <div class="duel-tag is-ink">躺赢局</div>
        <p class="duel-copy is-ink">${carriedRows.length >= 10 ? '兄弟们太能 C，把你稳稳抬进了胜利界面。' : '躺赢局不多，大多胜场都靠自己实打实拼出来。'}</p>
      </div>
    </div>
  </section>`;
}

// 09: THREE EXTREME MONOLITHS — Symmetric 3-Column Triptych with Unobstructed Top Hero Splashes (Paper / Lime / Black)
function s09Extremes() {
  return `<section class="scene s-tri" data-scene="9">
    <div class="tri-col is-paper anim-slam" style="--d:50ms">
      <div class="tri-art">${artImg(heroSplashKey(peakTaken.heroObj), peakTaken.heroObj.name)}</div>
      <div class="tri-body">
        <span class="flat-label is-dark">09 // 单局最能扛</span>
        <div class="tri-num">${num(peakTaken.taken)}</div>
        <div class="tri-hero">${artImg(peakTaken.heroObj.key, peakTaken.heroObj.name)}<b>${esc(peakTaken.heroObj.name)}</b></div>
        <p>单局硬吃最高伤害，前排站得像座山。</p>
      </div>
    </div>
    <div class="tri-col is-lime anim-slam" style="--d:130ms">
      <div class="tri-art">${artImg(heroSplashKey(peakHeal.heroObj), peakHeal.heroObj.name)}</div>
      <div class="tri-body">
        <span class="flat-label is-dark">单局最能奶 · 再生父母</span>
        <div class="tri-num">+${num(peakHeal.heal)}</div>
        <div class="tri-hero">${artImg(peakHeal.heroObj.key, peakHeal.heroObj.name)}<b>${esc(peakHeal.heroObj.name)}</b></div>
        <p>${totalAllySupport >= 10000 ? `全年为队友奶盾 <b>${num(Math.round(totalAllySupport / 10000))} 万</b>（总治疗 ${num(Math.round(totalHeal / 10000))} 万），全队再生父母。` : `全年累计回血 <b>${num(Math.round(totalHeal / 10000))} 万</b>，打完还满血。`}</p>
      </div>
    </div>
    <div class="tri-col is-black anim-slam" style="--d:210ms">
      <div class="tri-art">${artImg(heroSplashKey(peakCC.heroObj), peakCC.heroObj.name)}</div>
      <div class="tri-body">
        <span class="flat-label is-red">全年总控制</span>
        <div class="tri-num is-lime-txt">${num(totalCC)}<small>秒</small></div>
        <div class="tri-hero">${artImg(peakCC.heroObj.key, peakCC.heroObj.name)}<b>${esc(peakCC.heroObj.name)}</b></div>
        <p>单局最高控住对面 <b>${peakCC.cc} 秒</b>，想走根本走不掉。</p>
      </div>
    </div>
  </section>`;
}

// 10: COMBAT LEDGER — Total K/D/A Monoliths + 3 Symmetric Hero-Splash Record Cards (Max Kills / Max Assists / 0-Death Wins!)
function s10CombatLedger() {
  return `<section class="scene s-ledger" data-scene="10">
    <div class="pad ledger-layout">
      <div class="ledger-head anim" style="--d:40ms">
        <span class="flat-label is-lime">10 // 2026 全年战损账本</span>
        <span class="ledger-sub">全年累计击杀、阵亡、助攻与大乱斗极限战绩</span>
      </div>
      <div class="ledger-kda-grid">
        <div class="lk-slab is-lime" style="--i:0">
          <span>TOTAL KILLS · 全年总击杀</span>
          <strong data-count="${totalKills}">0</strong>
        </div>
        <div class="lk-slab is-red" style="--i:1">
          <span>TOTAL DEATHS · 全年阵亡</span>
          <strong data-count="${totalDeaths}">0</strong>
        </div>
        <div class="lk-slab is-paper" style="--i:2">
          <span>TOTAL ASSISTS · 全年总助攻</span>
          <strong data-count="${totalAssists}">0</strong>
        </div>
      </div>
      <div class="ledger-records">
        <div class="lr-card" style="--i:0">
          <div class="lr-art">${artImg(heroSplashKey(peakKills.heroObj), peakKills.heroObj.name)}</div>
          <div class="lr-body">
            <span class="flat-label is-yellow">单局杀疯纪录</span>
            <div class="lr-big"><strong>${peakKills.k}</strong><small>杀</small></div>
            <div class="lr-meta"><b>${esc(peakKills.heroObj.name)}</b><span>${peakKills.day} · ${peakKills.k}/${peakKills.d}/${peakKills.a}</span></div>
          </div>
        </div>
        <div class="lr-card" style="--i:1">
          <div class="lr-art">${artImg(heroSplashKey(peakAssists.heroObj), peakAssists.heroObj.name)}</div>
          <div class="lr-body">
            <span class="flat-label is-lime">单局助攻王</span>
            <div class="lr-big"><strong>${peakAssists.a}</strong><small>助攻</small></div>
            <div class="lr-meta"><b>${esc(peakAssists.heroObj.name)}</b><span>${peakAssists.day} · ${peakAssists.k}/${peakAssists.d}/${peakAssists.a}</span></div>
          </div>
        </div>
        <div class="lr-card is-accent" style="--i:2">
          <div class="lr-art">${artImg(heroSplashKey(zeroDeathHero), zeroDeathHero.name)}</div>
          <div class="lr-body">
            <span class="flat-label is-red">${zeroDeathWins > 0 ? '0 死不死战神局' : '最低阵亡胜局'}</span>
            <div class="lr-big"><strong>${zeroDeathWins > 0 ? zeroDeathWins : minWinDeaths}</strong><small>${zeroDeathWins > 0 ? '场' : '死'}</small></div>
            <p class="lr-note">${zeroDeathWins > 0 ? `整把一次没死还赢了 <b>${zeroDeathWins} 次</b>（代表：${esc(zeroDeathHero.name)}）` : '主打一个敢打敢拼，从不苟在塔后混战绩。'}</p>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

// 11: BLITZ VS MARATHON — Shortest Real Stomp Win vs Longest Epic Marathon Game!
function s11TempoSplit() {
  const blitzArt = heroSplashKey(tempoBlitz.heroObj);
  const maraArt = heroSplashKey(tempoMarathon.heroObj);
  return `<section class="scene s-tempo" data-scene="11">
    <div class="tempo-half is-blitz">
      <div class="tempo-art">${artImg(blitzArt, tempoBlitz.heroObj.name)}</div>
      <div class="tempo-body">
        <span class="flat-label is-dark">11 // ${tempoBlitz.win ? '最快平推胜局' : '最快结束一局'}</span>
        <span class="sfx-flat is-red is-sm">BLITZ!</span>
        <div class="tempo-clock is-ink">${tempoBlitz.duration}</div>
        <p class="tempo-desc is-ink">${tempoBlitz.day} · <b>${esc(tempoBlitz.heroObj.name)}</b>（${tempoBlitz.k}/${tempoBlitz.d}/${tempoBlitz.a}）<br>对面还没热身，水晶已经没了。</p>
      </div>
    </div>
    <div class="tempo-half is-marathon">
      <div class="tempo-art">${artImg(maraArt, tempoMarathon.heroObj.name)}</div>
      <div class="tempo-body">
        <span class="flat-label is-lime">最长史诗膀胱局</span>
        <span class="sfx-flat is-lime-sfx is-sm">OVERTIME!</span>
        <div class="tempo-clock is-white">${tempoMarathon.duration}</div>
        <p class="tempo-desc is-white">${tempoMarathon.day} · <b>${esc(tempoMarathon.heroObj.name)}</b>（${tempoMarathon.k}/${tempoMarathon.d}/${tempoMarathon.a}）${tempoMarathon.win ? '· 熬到最后拿下了！' : '· 鏖战到底虽败犹荣。'}</p>
        <div class="story-cue">下一幕 · 揭晓全年最头疼的对手 ↓</div>
      </div>
    </div>
  </section>`;
}

// 12: ARCH-NEMESIS — Guided Wanted-Poster Suspense -> Crisp B&W Villain Left + Solid Black Right
function s12Villain() {
  const lead = topNemesis[0];
  if (!lead) {
    return `<section class="scene s-villain" data-scene="12">
      <div class="pad" style="justify-content:center">
        <span class="flat-label is-yellow">12 // 全年最头疼的对手</span>
        <h2 class="protag-name">暂无头号克星</h2>
        <p class="mega-copy">已同步的对局样本还不多，多打几局就能揪出专克你的英雄。</p>
      </div>
    </section>`;
  }
  const leadArt = heroSplashKey(lead, 'battle');
  const unlocked = state.revealed.has('nemesis');
  return `<section class="scene s-villain ${unlocked ? 'is-unveiled' : ''}" data-scene="12">
    <div class="suspense-veil is-red-veil ${unlocked ? 'done' : ''}" id="nemesis-veil">
      <span class="flat-label is-yellow">12 // 悬念揭晓 · 全年最头疼的对手</span>
      <h3 class="sv-title">今年对面出现 TA <b>${lead.games} 次</b></h3>
      <p class="sv-clue">你只赢下 <b>${lead.wins} 局</b>，对阵胜率跌到 <b>${lead.rate}</b>——谁专克你？</p>
      <button type="button" class="flat-btn is-red-cta sv-btn" data-reveal="nemesis">掀开宿敌通缉令 →</button>
    </div>
    <div class="vil-left-art">
      ${artImg(leadArt, lead.name)}
      <div class="vil-lock-flash" aria-hidden="true"></div>
      <svg class="vil-marks" viewBox="0 0 400 400" preserveAspectRatio="none" aria-hidden="true">
        <path d="M24 62V24h38M338 24h38v38M376 338v38h-38M62 376H24v-38" fill="none" stroke="#ff2a5f" stroke-width="6"/>
      </svg>
    </div>
    <div class="pad vil-layout">
      <div class="vil-right">
        <div class="vil-head-row anim" style="--d:50ms">
          <span class="flat-label is-yellow">12 // 全年最头疼的对手</span>
          <span class="sfx-flat is-red is-sm">NEMESIS!</span>
        </div>
        <h2 class="vil-name anim-slam" style="--d:100ms">${esc(lead.name)}</h2>
        <div class="vil-blocks anim" style="--d:160ms">
          <div class="vb is-red" style="--i:0"><strong>${lead.rate}</strong><span>对阵胜率</span></div>
          <div class="vb is-ink" style="--i:1"><strong>${lead.games}</strong><span>遭遇局数</span></div>
          <div class="vb is-ink" style="--i:2"><strong>${lead.wins}</strong><span>你赢了</span></div>
        </div>
        <p class="vil-desc anim" style="--d:210ms">今年对面只要选出 <b>${esc(lead.name)}</b>，你打得最吃力——遭遇 ${lead.games} 局只赢了 ${lead.wins} 局。</p>
        ${topNemesis.length > 1 ? `<div class="vil-others anim" style="--d:260ms">
          ${topNemesis.slice(1).map((e, i) => `<div><i>#${i + 2}</i>${artImg(e.key, e.name)}<b>${esc(e.name)}</b><span>${e.games} 局</span><strong>${e.rate}</strong></div>`).join('')}
        </div>` : ''}
        <div class="story-cue anim" style="--d:310ms">下一幕 · 揭幕你的全年海克斯强化档案 ↓</div>
      </div>
    </div>
  </section>`;
}

// 11: FULL HEXTECH AUGMENT ARCHIVE — Spotlight + Filterable Complete Augment Data Wall (No guessing!)
function augTierClass(tier) {
  if (tier === '棱彩') return 'is-prism';
  if (tier === '黄金') return 'is-gold';
  return 'is-silver';
}

function renderAugmentArchive() {
  const tierCounts = { all: cards.length, '棱彩': 0, '黄金': 0, '白银': 0 };
  for (const c of cards) {
    if (c.tier && c.tier in tierCounts) tierCounts[c.tier]++;
  }
  let filtered = state.augTier === 'all' ? cards.slice() : cards.filter(c => c.tier === state.augTier);
  if (state.augSort === 'rate') {
    filtered.sort((a, b) => b.rateNum - a.rateNum || b.games - a.games || a.id - b.id);
  } else {
    filtered.sort((a, b) => b.games - a.games || b.wins - a.wins || a.id - b.id);
  }
  const pageSize = 7;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.max(0, Math.min(totalPages - 1, state.augPage || 0));
  const pageItems = filtered.slice(curPage * pageSize, (curPage + 1) * pageSize);
  const active = filtered.find(c => c.id === state.augId) || pageItems[0] || favoriteAug;
  const maxGames = Math.max(1, ...filtered.map(c => c.games));
  const tierTabs = [
    ['all', `全部 ${tierCounts.all}`],
    ['棱彩', `棱彩 ${tierCounts['棱彩']}`],
    ['黄金', `黄金 ${tierCounts['黄金']}`],
    ['白银', `白银 ${tierCounts['白银']}`],
  ].filter(([k]) => k === 'all' || tierCounts[k] > 0);

  return `
    <div class="aug-left">
      <span class="flat-label is-yellow">13 // 2026 海克斯强化档案</span>
      ${active && active.games > 0 ? `
        <div class="aug-hero-head">
          <div class="aug-hero-pic ${augTierClass(active.tier)}">${artImg(active.key, active.name)}</div>
          <div class="aug-hero-meta">
            <span class="aug-tier-tag ${augTierClass(active.tier)}">${esc(active.tier || '海克斯')}</span>
            <h2 class="aug-hero-name">${esc(active.name)}</h2>
          </div>
        </div>
        <div class="aug-hero-nums"><strong>${active.games} 局</strong><span>${active.wins} 胜 · 胜率 <b>${active.rate}</b></span></div>
      ` : '<h2 class="aug-hero-name">暂无强化记录</h2>'}
      <div class="aug-summary-strip">
        <div><strong>${cards.length}</strong><span>全年选过海克斯种数</span></div>
        <div><strong>${aceAug.games ? aceAug.rate : '—'}</strong><span>胜率王牌 · ${esc(aceAug.name)}</span></div>
      </div>
      <p class="aug-tip">支持按品质与胜率翻阅你今年选过的全部 ${cards.length} 种海克斯，点任意一条查看详情。</p>
    </div>
    <div class="aug-right">
      <div class="aug-toolbar">
        <div class="aug-tabs">
          ${tierTabs.map(([k, label]) => `<button type="button" class="aug-tab ${state.augTier === k ? 'active' : ''}" data-aug-tier="${k}">${label}</button>`).join('')}
        </div>
        <div class="aug-sorts">
          <button type="button" class="aug-sort-btn ${state.augSort === 'games' ? 'active' : ''}" data-aug-sort="games">按次数</button>
          <button type="button" class="aug-sort-btn ${state.augSort === 'rate' ? 'active' : ''}" data-aug-sort="rate">按胜率</button>
        </div>
      </div>
      <div class="aug-list">
        ${pageItems.length ? pageItems.map((c, idx) => {
          const rank = curPage * pageSize + idx + 1;
          const wPct = Math.max(6, Math.round(100 * c.games / maxGames));
          return `<button type="button" class="aug-row ${active && c.id === active.id ? 'active' : ''}" data-aug-item="${c.id}" style="--i:${idx}">
            <span class="aug-bar-bg" style="width:${wPct}%" aria-hidden="true"></span>
            <i>${pad(rank)}</i>
            ${artImg(c.key, c.name)}
            <b>${esc(c.name)}</b>
            <em class="aug-tier-mini ${augTierClass(c.tier)}">${esc(c.tier || '强化')}</em>
            <span class="aug-wr">${c.rate}</span>
            <strong>${c.games} 局</strong>
          </button>`;
        }).join('') : '<div class="aug-empty">该品质暂无选择记录</div>'}
      </div>
      ${totalPages > 1 ? `<div class="aug-pager">
        <button type="button" class="aug-page-btn" data-aug-page="${curPage - 1}" ${curPage <= 0 ? 'disabled' : ''}>← 上一页</button>
        <span>第 <b>${curPage + 1}</b> / ${totalPages} 页 · 共 ${filtered.length} 种</span>
        <button type="button" class="aug-page-btn" data-aug-page="${curPage + 1}" ${curPage >= totalPages - 1 ? 'disabled' : ''}>下一页 →</button>
      </div>` : ''}
    </div>`;
}

function renderAugVeilOrbit() {
  const pool = cards.filter(c => c.key && art[c.key]);
  if (!pool.length) return '';
  // 3 concentric Pop-Comic rings (10 + 16 + 22 = 48 augments filling the entire 16:9 comic poster!)
  const makeRing = (count, offset, cls) => {
    const nodes = [];
    for (let i = 0; i < count; i++) {
      const c = pool[(offset + i) % pool.length];
      const deg = (360 / count) * i;
      nodes.push(`<div class="ao-spoke" style="--deg:${deg}deg"><span class="ao-tile ${augTierClass(c.tier)}">${artImg(c.key, '')}</span></div>`);
    }
    return `<div class="ao-ring ${cls}">${nodes.join('')}</div>`;
  };
  // Comic action burst rays (16 crisp radial speed lines)
  const rays = Array.from({length: 16}, (_, i) => {
    const a = (i * 22.5) * Math.PI / 180;
    const x1 = 500 + Math.cos(a) * 190, y1 = 500 + Math.sin(a) * 190;
    const x2 = 500 + Math.cos(a) * 500, y2 = 500 + Math.sin(a) * 500;
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${i % 2 === 0 ? 'rgba(204,255,0,0.16)' : 'rgba(255,42,95,0.14)'}" stroke-width="${i % 2 === 0 ? 2 : 1.2}"/>`;
  }).join('');
  return `<div class="aug-astrolabe" aria-hidden="true">
    <svg class="ao-reticle" viewBox="0 0 1000 1000" fill="none">
      ${rays}
      <circle cx="500" cy="500" r="245" stroke="rgba(204,255,0,0.34)" stroke-width="2" stroke-dasharray="10 10"/>
      <circle cx="500" cy="500" r="350" stroke="rgba(255,225,53,0.28)" stroke-width="1.6"/>
      <circle cx="500" cy="500" r="460" stroke="rgba(255,42,95,0.30)" stroke-width="2" stroke-dasharray="16 10"/>
    </svg>
    ${makeRing(10, 0, 'is-inner')}
    ${makeRing(16, 10, 'is-mid')}
    ${makeRing(22, 26, 'is-outer')}
  </div>`;
}

function s13Augments() {
  const unlocked = state.revealed.has('aug') || cards.length === 0;
  return `<section class="scene s-blueprint ${unlocked ? 'is-unveiled' : ''}" data-scene="13">
    ${cards.length > 0 ? `<div class="suspense-veil is-bp-veil ${unlocked ? 'done' : ''}" id="aug-veil">
      ${renderAugVeilOrbit()}
      <div class="sv-core">
        <div class="sv-badges"><span class="sfx-flat is-red is-sm">HEXTECH!</span><span class="flat-label is-yellow">13 // 悬念揭晓 · 海克斯强化档案</span></div>
        <h3 class="sv-title">今年一共挑过 <b>${cards.length}</b> 种海克斯</h3>
        <p class="sv-clue">有一张你见一次拿一次，整整拿了 <b>${favoriteAug.games} 局</b>（胜率 <b>${favoriteAug.rate}</b>）——</p>
        <button type="button" class="flat-btn is-lime sv-btn" data-reveal="aug">揭幕全部海克斯数据 →</button>
      </div>
    </div>` : ''}
    <div class="pad aug-layout" id="aug-body">${renderAugmentArchive()}</div>
  </section>`;
}

// 12: CORE ARSENAL & GOLD — Left Solid Volt Lime Slab (Hero Item + Gold) + Right Pure Black List (ZERO boots/Poro!)
function renderArsenalList() {
  const focusHero = state.gearHero ? heroById(state.gearHero) : null;
  const list = focusHero ? itemRanks(focusHero.rows) : equipment;
  const topList = list.slice(0, 5);
  const active = list.find(x => x.id === state.gearId) || topList[0];
  const heroTabs = [{id: 0, name: '全部'}, ...heroes.slice(0, 4)];
  const activeBuyCount = active ? itemBuyCount(active) : Math.max(1, Math.floor(totalGold / 3500));
  const activeUnit = active ? itemMeasureWord(active.name) : '把';
  const activeItemName = active ? active.name : '无尽之刃';
  const activeWallTiles = active && active.key && art[active.key]
    ? Array.from({length: 24}, () => `<img src="${art[active.key]}" alt="" decoding="async" draggable="false">`).join('')
    : '';
  return `
    <div class="arm-left">
      ${activeWallTiles ? `<div class="mob-only mob-item-wall" aria-hidden="true">${activeWallTiles}</div>` : ''}
      <span class="flat-label is-dark">14 // 招牌成装武器架</span>
      ${active ? `
        <div class="arm-hero-row">
          <div class="arm-hero-pic">${artImg(active.key, active.name)}</div>
          <div class="arm-hero-txt">
            <h2 class="arm-hero-name">${esc(active.name)}</h2>
            <div class="arm-hero-nums"><strong>${active.games} 局</strong><span>${active.wins} 胜 · 胜率 ${active.rate}</span></div>
          </div>
        </div>
      ` : '<h2 class="arm-hero-name">暂无记录</h2>'}
      <div class="arm-gold-line" id="arm-gold-line">全年打钱 <b>${num(Math.round(totalGold / 10000))} 万</b> · ≈ 可买 <b>${num(activeBuyCount)}</b> ${activeUnit}<b>${esc(activeItemName)}</b></div>
    </div>
    <div class="arm-right">
      <div class="arm-tabs">
        ${heroTabs.map(h => `<button class="arm-tab ${state.gearHero === h.id ? 'active' : ''}" data-gear-hero="${h.id}">${esc(h.name)}</button>`).join('')}
      </div>
      <div class="arm-rows">
        ${topList.map((it, i) => `<button class="arm-row ${active && it.id === active.id ? 'active' : ''}" data-gear-item="${it.id}" style="--i:${i}">
          <i>0${i + 1}</i>
          ${artImg(it.key, it.name)}
          <b>${esc(it.name)}</b>
          <span>${it.rate}</span>
          <strong>${it.games} 局</strong>
        </button>`).join('')}
      </div>
      <div class="story-cue">下一幕 · 撕开封条，看看凌晨谁一直陪着你 ↓</div>
    </div>`;
}

function s14Arsenal() {
  return `<section class="scene s-arsenal" data-scene="14">
    <div class="arm-split" id="armory-body">${renderArsenalList()}</div>
  </section>`;
}

// 15: PARTNERS — Dedicated FULL-SCREEN Jinx × Vi Hard Split + Tear-Off Hazard Tape!
function s15Partner() {
  const hasSquad = partners.length > 0;
  const heroNote = hasSquad
    ? (partner.heroName ? `那局你选了 ${esc(partner.myHero.name)}，TA 选了 ${esc(partner.heroName)}，打完已是${partner.endTod} ${partner.end}。` : `${partner.day}${partner.endTod} ${partner.end}，你们又一起打完了一局。`)
    : '已同步的对局里暂无高频同队记录，下次拉上熟人开黑这里就会记住你们的默契。';
  return `<section class="scene s-partner" data-scene="15">
    <div class="pt-art-row">
      <div class="pt-jinx">${artImg('arcane', '金克丝')}<span class="flat-bubble b-l">最后一把？</span></div>
      <div class="pt-vi">${artImg('duo', '蔚')}<span class="flat-bubble b-r">行，再来一把！</span></div>
    </div>
    <div class="pt-bar">
      <div class="pt-bar-inner anim-slam" style="--d:90ms">
        <span class="flat-label is-lime">15 // 年度同队头号拍档</span>
        ${hasSquad ? `
          <div class="pt-seal-box">
            <div class="pt-name">「${esc(partner.name)}」</div>
            <button class="hazard-tape-btn ${state.partnerRevealed ? 'torn' : ''}" id="partner-seal" data-unseal>
              <span>撕开封条 · 揭晓是谁 →</span>
            </button>
          </div>
          <div class="pt-meta">
            <span><b>${partner.games}</b> 局同队</span>
            <span><b>${partner.wins}</b> 局共胜</span>
            <span>胜率 <b>${partner.rate}</b></span>
          </div>
          <p class="pt-note">${heroNote}</p>
          ${partners.length > 1 ? `<div class="pt-others">${partners.slice(1, 4).map((p, i) => `<span>0${i + 2} ${esc(p.name)} <b>${p.games}局</b></span>`).join('')}</div>` : ''}
        ` : `<div class="pt-name">独行峡谷狠人</div><p class="pt-note">${heroNote}</p>`}
      </div>
    </div>
  </section>`;
}

// 16: CARRY VS TILT — Dedicated Full-Screen Hard Split (Lime Carry Left vs Crimson B&W Tilt Right)
function s16Mates() {
  return `<section class="scene s-mates" data-scene="16">
    <div class="mate-half is-carry anim-slam" style="--d:60ms">
      ${carryMate ? `
        <div class="mh-art">${artImg(heroSplashKey(carryMate.heroObj, 'fist'), carryMate.heroObj.name)}<span class="flat-bubble b-carry">躺好，这把看我 C！</span></div>
        <div class="mh-slab is-lime">
          <span class="flat-label is-dark">16 // 最强大腿队友 · ${esc(carryMate.name)}</span>
          <div class="mh-big">${num(carryMate.damage)}<span>队友伤害 · 占队 ${carryMate.share}%</span></div>
          <p>${carryMate.day} 队友用 <b>${esc(carryMate.heroObj.name)}</b>（${carryMate.k}/${carryMate.d}/${carryMate.a}）轰穿全场，你玩 ${esc(carryMate.myHeroObj.name)}${carryMate.win === false ? ' 差一步翻盘' : ' 躺得明明白白'}。</p>
        </div>
      ` : `<div class="mh-slab is-lime" style="flex:1;justify-content:center"><span class="flat-label is-dark">16 // CARRY MODE</span><div class="mh-big">${num(avgDamage)}<span>场均伤害</span></div><p>大多数局都靠自己硬扛。</p></div>`}
    </div>

    <div class="mate-half is-oops anim-slam" style="--d:150ms">
      ${intMate ? `
        <div class="mh-art is-mono">${artImg(heroSplashKey(intMate.heroObj, 'night'), intMate.heroObj.name)}<span class="flat-bubble b-oops">这波我的，下把一定…</span></div>
        <div class="mh-slab is-red">
          <span class="flat-label is-dark">头号战犯队友 · ${esc(intMate.name)}</span>
          <div class="mh-big is-white">${intMate.k} / ${intMate.d} / ${intMate.a}</div>
          <p>${intMate.day} 队友用 <b>${esc(intMate.heroObj.name)}</b> 贡献名场面。别笑，你自己最多的一把也死了 <b>${maxSelfDeaths} 次</b>。</p>
        </div>
      ` : `<div class="mh-slab is-red" style="flex:1;justify-content:center"><span class="flat-label is-dark">NO EXCUSES</span><div class="mh-big is-white">最多 ${maxSelfDeaths} 死</div><p>整体算稳健老哥。</p></div>`}
    </div>
  </section>`;
}

// 17: LUCKY CHARM VS CURSED DUO — Highest-Winrate Friend vs Lowest-Winrate Friend (1-Tap Group-Chat Reveal!)
function s17LuckyCursed() {
  const hasPair = Boolean(luckyPartner && cursedPartner);
  const unlocked = state.revealed.has('luck') || !hasPair;
  return `<section class="scene s-luck ${unlocked ? 'is-unveiled' : ''}" data-scene="17">
    ${hasPair ? `<div class="suspense-veil ${unlocked ? 'done' : ''}" id="luck-veil">
      <span class="flat-label is-lime">17 // 悬念揭晓 · 开黑福星 VS 快乐内鬼</span>
      <h3 class="sv-title">同队 ≥ ${luckMinGames} 局的熟人里</h3>
      <p class="sv-clue">有人带你胜率飙到 <b>${luckyPartner.rate}</b>，有人陪你跌到 <b>${cursedPartner.rate}</b>——发群里之前先看看是谁？</p>
      <button type="button" class="flat-btn is-lime sv-btn" data-reveal="luck">揭晓开黑福星与快乐内鬼 →</button>
    </div>` : ''}
    ${hasPair ? `
      <div class="luck-half is-lucky">
        <div class="luck-art">${artImg(heroSplashKey(luckyPartnerHero), luckyPartnerHero.name)}<span class="flat-bubble b-carry">抱紧这根锦鲤，稳赢！</span></div>
        <div class="luck-body">
          <div class="luck-head-row"><span class="flat-label is-dark">17 // 年度上分福星</span><span class="sfx-flat is-red is-sm">LUCKY STAR!</span></div>
          <div class="luck-rate is-ink">${luckyPartner.rate}</div>
          <h2 class="luck-name is-ink">「${esc(luckyPartner.name)}」</h2>
          <div class="luck-stat is-ink">同队 <b>${luckyPartner.games} 局</b> · 共赢 <b>${luckyPartner.wins} 局</b></div>
          <p class="luck-quote is-ink">和 TA 排一起胜率稳得一批，开黑头号大腿锦鲤！</p>
        </div>
      </div>
      <div class="luck-half is-cursed">
        <div class="luck-art is-mono">${artImg(heroSplashKey(cursedPartnerHero), cursedPartnerHero.name)}<span class="flat-bubble b-oops">菜归菜，下把还叫我！</span></div>
        <div class="luck-body">
          <div class="luck-head-row"><span class="flat-label is-yellow">年度快乐内鬼</span><span class="sfx-flat is-ink-sfx is-sm">WHOOPS!</span></div>
          <div class="luck-rate is-white">${cursedPartner.rate}</div>
          <h2 class="luck-name is-white">「${esc(cursedPartner.name)}」</h2>
          <div class="luck-stat is-white">同队 <b>${cursedPartner.games} 局</b> · 只赢 <b>${cursedPartner.wins} 局</b></div>
          <p class="luck-quote is-white">嘴上嫌弃战绩，但下把开黑还是第一时间拉 TA！</p>
        </div>
      </div>
    ` : `<div class="pad" style="justify-content:center;align-items:center;text-align:center;gap:14px">
      <span class="flat-label is-lime">17 // 独行乱斗狠人</span>
      <h2 class="protag-name">单排靠自己</h2>
      <p class="mega-copy">今年高频同队熟人不多，没有固定福星也没有内鬼，全凭自己硬 C。</p>
    </div>`}
  </section>`;
}

// 18: POWER GRID & FINALE — Left Solid Black Marvel Power Grid + Right Solid Paper Back Cover
function s18Finale() {
  const mainHero = heroes[0];
  return `<section class="scene s-finale" data-scene="18">
    <div class="fin-left anim-slam" style="--d:60ms">
      <div class="fin-grade-row">
        <span class="sfx-flat is-red">${comicGrade}</span>
        <span class="fin-code">${heroArchetype.codename}</span>
      </div>
      <h2 class="fin-arch">${heroArchetype.title}</h2>
      <p class="fin-quote">「${heroArchetype.quote}」</p>
      <div class="power-open-grid">
        ${powerGrid.map(p => {
          const segs = Math.max(1, Math.min(7, Math.round(p.score / 14.2)));
          return `<div class="pg-row">
            <span class="pg-code">${p.code}</span>
            <span class="pg-label">${p.label}</span>
            <div class="pg-blocks">${Array.from({length: 7}, (_, idx) => `<i class="${idx < segs ? 'on' : ''}" style="--i:${idx}"></i>`).join('')}</div>
            <strong class="pg-val">${p.score}</strong>
          </div>`;
        }).join('')}
      </div>
      <div class="fin-tags">${heroStamps.slice(0, 3).map(s => `<i>${esc(s)}</i>`).join('')}</div>
    </div>

    <div class="fin-right anim" style="--d:160ms">
      <span class="flat-label is-dark">18 // 2026 年度终章 · 明年继续</span>
      <h2 class="fin-title">明年，<br><mark>再来一局？</mark></h2>
      <div class="fin-kpis">
        <div style="--i:0"><strong>${all.games}</strong><span>总局数</span></div>
        <div style="--i:1"><strong>${totalHours}h</strong><span>总时长</span></div>
        <div style="--i:2"><strong>${all.rate}</strong><span>总胜率</span></div>
        <div style="--i:3"><strong>${esc(mainHero.name)}</strong><span>年度本命</span></div>
      </div>
      <div class="fin-actions">
        <button class="flat-btn is-lime" data-open-poster>生成 1080×1920 无框纪念海报 →</button>
        <div class="fin-sub-btns">
          <button class="flat-btn is-paper-alt" data-replay>从封面再翻一遍</button>
          <a class="flat-btn is-paper-alt" href="/">返回海斗数据</a>
        </div>
      </div>
      <div class="fin-foot"><span>@${esc(report.player)} · ${esc(report.region)}</span>${barcodeSvg()}</div>
    </div>
  </section>`;
}

// [title, subtitle, chromeTone ('dark' = light text on dark top | 'light' = dark text on paper/lime top), renderFn]
const sceneDefs = [
  ['特刊封面', 'ISSUE #26 · 再来一局！', 'dark', s00Cover],
  ['全年局数', '海斗全年出勤记录', 'light', s01Games],
  ['乱斗耗时', '12 个月开黑走势', 'dark', s02Hours],
  ['全年胜负', '连胜巅峰与连跪头铁夜', 'light', s03WinLoss],
  ['最晚一局', '午夜开黑与下线习惯', 'dark', s04Midnight],
  ['年度本命', '破幅主角与 Top 5', 'dark', s05Protagonist],
  ['英雄图鉴', '解锁进度与胜率王牌', 'light', s06Pool],
  ['最高伤害', 'KRA-KOOM! 个人最高输出', 'dark', s07PeakDamage],
  ['闪电对劈', '尽力局 VS 躺赢局', 'dark', s08Duel],
  ['三大极限', '最能扛 · 奶盾再生父母 · 控制', 'light', s09Extremes],
  ['战损账本', '总 KDA · 最高杀/助攻 · 0 死局', 'dark', s10CombatLedger],
  ['极速与鏖战', '最快平推 VS 史诗膀胱局', 'light', s11TempoSplit],
  ['最头疼对手', '对阵最吃力的头号宿敌', 'dark', s12Villain],
  ['海克斯档案', '星环仪揭幕与全量强化库', 'dark', s13Augments],
  ['招牌成装', '核心武器架与动态金币换算', 'light', s14Arsenal],
  ['双城拍档', '金克丝×蔚与撕封条揭晓', 'dark', s15Partner],
  ['大腿与战犯', '最强大腿队友 VS 头号战犯', 'dark', s16Mates],
  ['福星与内鬼', '上分锦鲤 VS 快乐内鬼', 'light', s17LuckyCursed],
  ['能力封底', '五维能力格与高清海报', 'dark', s18Finale],
];

// 1080x1920 100% Flat Borderless Pop-Comic Poster Studio (v5 — ZERO shadows, ZERO borders, pure hard-edge blocks)
const posterImgCache = new Map();
function loadPosterImg(key) {
  if (!key || !art[key]) return Promise.resolve(null);
  if (!posterImgCache.has(key)) {
    const img = new Image();
    img.src = art[key];
    posterImgCache.set(key, img.decode().then(() => img).catch(() => null));
  }
  return posterImgCache.get(key);
}

function drawCoverImage(ctx, img, x, y, w, h, filterStr = 'none', focusY = 0.2) {
  if (!img) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (filterStr !== 'none') ctx.filter = filterStr;
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale, dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) * focusY, dw, dh);
  ctx.restore();
}

function drawBarcode(ctx, x, y, color) {
  const widths = [4, 2, 3, 2, 6, 2, 2, 3, 4, 2, 3, 3, 2, 4, 2, 2, 6, 3, 2, 3, 2, 4, 3];
  ctx.save();
  ctx.fillStyle = color;
  let cx = x;
  widths.forEach((w, i) => {
    if (i % 2 === 0) ctx.fillRect(cx, y, w * 2.1, 46);
    cx += w * 2.4;
  });
  ctx.font = '700 17px monospace';
  ctx.fillText('2026-HAIDOU-026', x, y + 66);
  ctx.restore();
}

async function renderCinemaPoster(showName, tpl = 'issue', heroIdx = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  const pickedHero = heroes[heroIdx] || heroes[0];
  const bgKey = heroSplashKey(pickedHero);
  const [heroBg, heroIcon] = await Promise.all([
    loadPosterImg(bgKey),
    loadPosterImg(pickedHero.key),
    document.fonts.load('900 56px SmileyTitle', '海斗年度特刊').catch(() => {}),
    document.fonts.load('400 44px ComicSFX', 'HEXTECH ARAM').catch(() => {}),
    document.fonts.load('900 56px Annual', '海斗年度特刊').catch(() => {}),
    document.fonts.load('italic 900 72px Barlow').catch(() => {})
  ]);

  const titleFont = 'SmileyTitle,Annual,"Noto Sans SC","Microsoft YaHei",sans-serif';
  const comicFont = 'ComicSFX,Barlow,Impact,sans-serif';
  const cn = 'Annual,"Noto Sans SC","Microsoft YaHei",sans-serif';
  const numFont = 'Barlow,Impact,sans-serif';
  const playerLine = showName ? `@${report.player} · ${report.region}` : `2026 海斗玩家 · ${report.region}`;

  if (tpl === 'card') {
    // EDITION 2: PURE FLAT BLACK & LIME POWER ARCHIVE (Hard horizontal cut — ZERO blur fades!)
    ctx.fillStyle = '#08080b';
    ctx.fillRect(0, 0, 1080, 1920);
    // Top solid masthead band
    ctx.fillStyle = '#ccff00';
    ctx.fillRect(0, 0, 1080, 126);
    ctx.fillStyle = '#08080b';
    ctx.font = `400 62px ${comicFont}`;
    ctx.fillText('HEXTECH ARAM // ISSUE #26', 54, 86);
    ctx.fillStyle = '#ff2a5f';
    ctx.fillRect(880, 0, 200, 126);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = `400 66px ${comicFont}`;
    ctx.fillText(comicGrade, 980, 88);
    ctx.textAlign = 'left';

    // Hard-edge clean hero panel (edge-to-edge full width!)
    drawCoverImage(ctx, heroBg, 0, 126, 1080, 740, 'contrast(1.14) saturate(1.16)', 0.14);

    // Solid black lower monolith
    ctx.fillStyle = '#08080b';
    ctx.fillRect(0, 866, 1080, 1054);

    ctx.fillStyle = '#ccff00';
    ctx.font = `400 38px ${comicFont}`;
    ctx.fillText(heroArchetype.codename, 56, 944);
    ctx.fillStyle = '#f5f1e6';
    ctx.font = `900 124px ${titleFont}`;
    ctx.fillText(heroArchetype.title, 54, 1066, 972);
    ctx.fillStyle = '#ffe135';
    ctx.font = `700 30px ${cn}`;
    ctx.fillText(`“${heroArchetype.quote}”`, 56, 1134, 968);

    // Pure flat 5-axis Marvel Power Grid
    powerGrid.forEach((p, idx) => {
      const py = 1200 + idx * 82;
      ctx.fillStyle = '#ccff00';
      ctx.font = `400 34px ${comicFont}`;
      ctx.fillText(p.code, 56, py + 40);
      ctx.fillStyle = '#f5f1e6';
      ctx.font = `700 28px ${cn}`;
      ctx.fillText(p.label, 150, py + 38);
      const segs = Math.max(1, Math.min(7, Math.round(p.score / 14.2)));
      for (let s = 0; s < 7; s++) {
        ctx.fillStyle = s < segs ? (idx === 4 ? '#ff2a5f' : '#ccff00') : '#1c1c24';
        ctx.fillRect(314 + s * 86, py + 10, 72, 34);
      }
      ctx.fillStyle = '#ffe135';
      ctx.font = `italic 900 40px ${numFont}`;
      ctx.textAlign = 'right';
      ctx.fillText(String(p.score), 1024, py + 42);
      ctx.textAlign = 'left';
    });

    // Flat lime bottom stat bar
    ctx.fillStyle = '#ccff00';
    ctx.fillRect(0, 1656, 1080, 166);
    const kpis = [[`${all.games} 局`, '全年局数'], [`${totalHours}h`, '乱斗时长'], [all.rate, '总胜率'], [pickedHero.name, '封面主角']];
    kpis.forEach(([v, l], i) => {
      const cx = 135 + i * 270;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#08080b';
      ctx.font = i === 3 ? `900 42px ${titleFont}` : `italic 900 54px ${numFont}`;
      ctx.fillText(v, cx, 1738, 240);
      ctx.font = `700 24px ${cn}`;
      ctx.fillText(l, cx, 1784);
    });
    ctx.textAlign = 'left';
  } else {
    // EDITION 1: PURE FLAT POP-COMIC ISSUE COVER (Hard diagonal slash, ZERO blurry gradients!)
    ctx.fillStyle = '#f5f1e6';
    ctx.fillRect(0, 0, 1080, 1920);

    // Solid black top masthead
    ctx.fillStyle = '#08080b';
    ctx.fillRect(0, 0, 1080, 218);
    ctx.fillStyle = '#ccff00';
    ctx.fillRect(0, 0, 182, 218);
    ctx.fillStyle = '#08080b';
    ctx.textAlign = 'center';
    ctx.font = `italic 900 76px ${numFont}`;
    ctx.fillText('H×', 91, 114);
    ctx.fillStyle = '#ff2a5f';
    ctx.font = `400 42px ${comicFont}`;
    ctx.fillText('#26', 91, 178);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f5f1e6';
    ctx.font = `400 116px ${comicFont}`;
    ctx.fillText('HEXTECH ARAM', 214, 134);
    ctx.fillStyle = '#ccff00';
    ctx.font = `700 26px ${cn}`;
    ctx.fillText(`海斗数据 ${report.year} 年度特刊 · ${report.period}`, 216, 186);

    // Hard diagonal cut hero panel edge-to-edge
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 218);
    ctx.lineTo(1080, 218);
    ctx.lineTo(1080, 1080);
    ctx.lineTo(0, 1210);
    ctx.closePath();
    ctx.clip();
    drawCoverImage(ctx, heroBg, 0, 218, 1080, 1000, 'contrast(1.14) saturate(1.16)', 0.14);
    ctx.restore();

    // Solid flat crimson POW! slab
    ctx.save();
    ctx.translate(932, 304);
    ctx.rotate(0.1);
    ctx.fillStyle = '#ff2a5f';
    ctx.fillRect(-90, -40, 180, 80);
    ctx.fillStyle = '#ffffff';
    ctx.font = `400 50px ${comicFont}`;
    ctx.textAlign = 'center';
    ctx.fillText('POW!', 0, 16);
    ctx.restore();
    ctx.textAlign = 'left';

    // Diagonal electric-lime ribbon cutting cleanly across the cover seam
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 1196);
    ctx.lineTo(1080, 1066);
    ctx.lineTo(1080, 1140);
    ctx.lineTo(0, 1270);
    ctx.closePath();
    ctx.fillStyle = '#ccff00';
    ctx.fill();
    ctx.restore();

    // Giant solid black title on pure comic paper
    ctx.fillStyle = '#08080b';
    ctx.font = `900 154px ${titleFont}`;
    ctx.fillText('再来一局!', 54, 1408);
    ctx.fillStyle = '#ff2a5f';
    ctx.font = `900 52px ${titleFont}`;
    ctx.fillText(`${heroArchetype.title} · ${pickedHero.name}`, 58, 1484, 720);
    ctx.fillStyle = '#08080b';
    ctx.font = `700 28px ${cn}`;
    ctx.fillText(playerLine, 58, 1536);

    // Flat solid 4-block edge-to-edge stat strip
    const blocks = [
      [String(all.games), '全年局数', '#08080b', '#ccff00'],
      [`${totalHours}h`, '乱斗时长', '#ccff00', '#08080b'],
      [all.rate, '总胜率', '#ff2a5f', '#ffffff'],
      [`${bestStreak}连胜`, '最长连胜', '#08080b', '#f5f1e6'],
    ];
    blocks.forEach(([v, l, bg, fg], i) => {
      const bx = i * 270;
      ctx.fillStyle = bg;
      ctx.fillRect(bx, 1580, 270, 200);
      ctx.textAlign = 'center';
      ctx.fillStyle = fg;
      ctx.font = i === 3 ? `900 58px ${titleFont}` : `italic 900 72px ${numFont}`;
      ctx.fillText(v, bx + 135, 1692, 240);
      ctx.font = `700 24px ${cn}`;
      ctx.fillText(l, bx + 135, 1744);
    });
    ctx.textAlign = 'left';

    if (heroIcon) ctx.drawImage(heroIcon, 780, 1344, 108, 108);
    drawBarcode(ctx, 738, 1474, '#08080b');
  }

  // Minimal colophon
  ctx.fillStyle = tpl === 'issue' ? '#08080b' : 'rgba(245,241,230,0.62)';
  ctx.font = `700 24px ${cn}`;
  ctx.fillText(isLive ? `HAIDOU DATA · ${report.period}` : 'DEMO EDITION · ISSUE #26', 54, 1878);
  ctx.textAlign = 'right';
  ctx.fillStyle = tpl === 'issue' ? '#08080b' : '#ccff00';
  ctx.font = `italic 900 30px ${numFont}`;
  ctx.fillText('HAIDOUDATA.TOP', 1026, 1878);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

// 16-Screen Flat Borderless Pop-Comic Pure-Scroll Controller with Explicit Data Consent Gate (v5.1)
const deck = document.querySelector('#deck');
const folioEl = document.querySelector('#page-folio');
const progressFill = document.querySelector('#edge-progress-fill');
const soundBtn = document.querySelector('#sound-btn');
const tocSheet = document.querySelector('#toc-sheet');
const posterSheet = document.querySelector('#poster-sheet');
const consentSheet = document.querySelector('#consent-sheet');
const pageWipe = document.querySelector('#page-wipe');
const launchBurst = document.querySelector('#launch-burst');
const mobTicker = document.querySelector('#mob-ticker');
const mobTickerTrack = document.querySelector('#mob-ticker-track');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CONSENT_STORAGE_KEY = 'haidou_annual_2026_consent_v1:' + String(liveMeta?.account_id || 'demo');

deck.innerHTML = sceneDefs.map(d => d[3]()).join('');
const scenes = Array.from(deck.querySelectorAll('.scene'));
const consentCheck = document.querySelector('#consent-check');
const consentBox = document.querySelector('#consent-box');
const consentWarn = document.querySelector('#consent-warn');

let heroRoulettePlayed = false;
let consented = false;
let pendingAction = null;

function readSavedConsent() {
  try { return localStorage.getItem(CONSENT_STORAGE_KEY) === '1'; } catch { return false; }
}
function saveConsent() {
  try { localStorage.setItem(CONSENT_STORAGE_KEY, '1'); } catch {}
}

// Progressive lazy image hydration + async GPU decode pre-warming (eliminates scroll-in decode hitch!)
function hydrateContainerImages(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll('img[data-src]').forEach(img => {
    const src = img.getAttribute('data-src');
    if (src) {
      img.removeAttribute('data-src');
      img.src = src;
      if (typeof img.decode === 'function') img.decode().catch(() => {});
    }
  });
}

function hydrateWindow(centerIdx) {
  const order = [centerIdx, centerIdx + 1, centerIdx + 2, centerIdx - 1];
  for (const idx of order) {
    if (idx >= 0 && idx < scenes.length) hydrateContainerImages(scenes[idx]);
  }
}

deck.addEventListener('error', e => {
  const img = e.target;
  if (!img || img.tagName !== 'IMG') return;
  const tries = Number(img.dataset.retry || 0);
  const baseSrc = img.dataset.origSrc || img.getAttribute('src') || '';
  if (!baseSrc || baseSrc.startsWith('data:') || tries >= 3) return;
  img.dataset.origSrc = baseSrc;
  img.dataset.retry = String(tries + 1);
  const sep = baseSrc.includes('?') ? '&' : '?';
  setTimeout(() => { img.src = `${baseSrc}${sep}_r=${tries + 1}`; }, 450 * (tries + 1));
}, true);

function setConsent(ok) {
  consented = Boolean(ok);
  if (consentCheck) consentCheck.checked = consented;
  deck.classList.toggle('is-locked', !consented);
  consentBox?.classList.toggle('is-agreed', consented);
  if (consented && consentWarn) consentWarn.textContent = '';
}

function promptConsent(action) {
  if (consented) return true;
  pendingAction = action || { type: 'scene', index: 1 };
  if (consentWarn) consentWarn.textContent = '';
  consentSheet.classList.add('open');
  CinemaAudio.chime('tick');
  return false;
}

consentCheck?.addEventListener('change', () => {
  if (consentCheck.checked && consentWarn) consentWarn.textContent = '';
  consentBox?.classList.toggle('is-agreed', consentCheck.checked);
});

function runCountUps(sceneEl) {
  sceneEl.querySelectorAll('[data-count]').forEach(el => {
    const target = Number(el.dataset.count || 0);
    const suffix = el.dataset.suffix || '';
    const decimals = Number(el.dataset.decimals || 0);
    if (reduceMotion) {
      el.textContent = (decimals ? target.toFixed(decimals) : Math.round(target).toLocaleString('zh-CN')) + suffix;
      return;
    }
    const start = performance.now();
    const duration = 1080;
    function frame(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      const current = target * eased;
      el.textContent = (decimals ? current.toFixed(decimals) : Math.round(current).toLocaleString('zh-CN')) + suffix;
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

function runHeroRoulette(force = false) {
  const veil = document.querySelector('#hero-roulette');
  const img = document.querySelector('#roulette-img');
  if (!veil || (!force && heroRoulettePlayed) || reduceMotion) {
    veil?.classList.add('done');
    return;
  }
  heroRoulettePlayed = true;
  const pool = heroes.slice(0, 6).map(h => art[h.key]).filter(Boolean);
  if (pool.length < 2) { veil.classList.add('done'); return; }
  veil.classList.remove('done');
  let step = 0;
  function nextTick() {
    img.src = pool[step % pool.length];
    CinemaAudio.chime('tick');
    step++;
    if (step < 10) setTimeout(nextTick, 55 + step * 14);
    else {
      img.src = art[heroes[0].key] || pool[0];
      CinemaAudio.chime('reveal');
      setTimeout(() => veil.classList.add('done'), 260);
    }
  }
  nextTick();
}

let wipeTimer = 0;
function triggerPageWipe(dir) {
  if (!pageWipe || reduceMotion) return;
  clearTimeout(wipeTimer);
  pageWipe.classList.remove('run-down', 'run-up');
  void pageWipe.offsetWidth;
  pageWipe.classList.add(dir >= 0 ? 'run-down' : 'run-up');
  wipeTimer = setTimeout(() => pageWipe.classList.remove('run-down', 'run-up'), 660);
}

let launchTimer = 0;
let launchTargetIdx = 1;
let launchState = 'idle'; // 'idle' | 'closing' | 'waiting' | 'opening'

function playLaunchSequence(targetIdx = 1) {
  if (!launchBurst || reduceMotion) {
    goTo(targetIdx, true, true);
    return;
  }
  clearTimeout(launchTimer);
  launchTargetIdx = targetIdx;
  launchState = 'closing';
  hydrateWindow(targetIdx);
  launchBurst.classList.remove('is-waiting', 'is-opening');
  void launchBurst.offsetWidth;
  launchBurst.classList.add('is-waiting');
  CinemaAudio.chime('flip');
  // Once closed (~560ms), snap deck cleanly behind the curtain & wait for user click to tear open!
  launchTimer = setTimeout(() => {
    if (launchState !== 'closing') return;
    launchState = 'waiting';
    programmaticLockUntil = performance.now() + 900;
    deck.scrollTo({ top: launchTargetIdx * deck.clientHeight, behavior: 'instant' });
  }, 560);
}

function finishLaunchReveal() {
  if (!launchBurst || (launchState !== 'waiting' && launchState !== 'closing')) return;
  clearTimeout(launchTimer);
  launchState = 'opening';
  programmaticLockUntil = performance.now() + 950;
  deck.scrollTo({ top: launchTargetIdx * deck.clientHeight, behavior: 'instant' });
  activateScene(launchTargetIdx, true, true);
  CinemaAudio.chime('reveal');
  launchBurst.classList.remove('is-waiting');
  launchBurst.classList.add('is-opening');
  launchTimer = setTimeout(() => {
    launchBurst.classList.remove('is-opening');
    launchState = 'idle';
  }, 880);
}

launchBurst?.addEventListener('click', () => finishLaunchReveal());

function activateScene(index, silent = false, skipWipe = false) {
  const prev = state.scene;
  const clamped = Math.max(0, Math.min(scenes.length - 1, index));
  const changed = clamped !== prev;
  state.scene = clamped;
  hydrateWindow(clamped);
  if (changed && !skipWipe) triggerPageWipe(clamped > prev ? 1 : -1);
  scenes.forEach((el, i) => {
    const active = i === clamped;
    el.classList.toggle('is-active', active);
    if (active) el.classList.add('is-seen');
    // GPU culling: hide far-away off-screen scene contents (|i - clamped| > 2) while preserving exact scroll height
    el.classList.toggle('is-far', i !== 0 && Math.abs(i - clamped) > 2);
  });
  const def = sceneDefs[clamped];
  document.body.dataset.chrome = def[2];
  if (mobTicker && mobTickerTrack) {
    mobTicker.classList.toggle('is-hidden', clamped === 0);
    if (clamped > 0) {
      const seg = `${pad(clamped + 1)} / ${pad(scenes.length)} · ${def[0]} · ${def[1]}`;
      mobTickerTrack.textContent = `${seg}   ///   ${seg}   ///   ${seg}   ///   ${seg}`;
    }
  }
  if (folioEl) folioEl.textContent = `${pad(clamped + 1)} / ${pad(scenes.length)}`;
  if (progressFill) progressFill.style.width = `${((clamped + 1) / scenes.length) * 100}%`;
  if (changed && !silent) CinemaAudio.chime(clamped === scenes.length - 1 ? 'reveal' : 'step');
  if (changed || clamped === 0) runCountUps(scenes[clamped]);
  if (location.hash !== '#' + (clamped + 1)) {
    try { history.replaceState(null, '', '#' + (clamped + 1)); } catch {}
  }
}

let programmaticLockUntil = 0;
function goTo(index, silent = false, instant = false) {
  const prev = state.scene;
  const clamped = Math.max(0, Math.min(scenes.length - 1, index));
  if (clamped > 0 && !promptConsent({ type: 'scene', index: clamped })) return;
  const multiJump = Math.abs(clamped - prev) > 1;
  programmaticLockUntil = performance.now() + ((instant || multiJump) ? 180 : 620);
  activateScene(clamped, silent, instant);
  const top = clamped * deck.clientHeight;
  deck.scrollTo({ top, behavior: (instant || multiJump || reduceMotion) ? 'instant' : 'smooth' });
}

// Immediate IntersectionObserver sync so scrolling back to Page 1 (or dragging scrollbar) NEVER lags or blanks!
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => {
    if (!consented || performance.now() < programmaticLockUntil) return;
    for (const entry of entries) {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
        const idx = Number(entry.target.dataset.scene);
        if (Number.isInteger(idx) && idx !== state.scene) activateScene(idx, false, true);
      }
    }
  }, { root: deck, threshold: [0.55] });
  scenes.forEach(s => io.observe(s));
}

// Sync active screen cleanly on native touch/trackpad/scrollbar scrolling
let scrollDebounce = 0;
deck.addEventListener('scroll', () => {
  if (!consented) {
    if (deck.scrollTop > 0) deck.scrollTop = 0;
    return;
  }
  const h = deck.clientHeight || window.innerHeight || 1;
  const approx = Math.max(0, Math.min(scenes.length - 1, Math.round(deck.scrollTop / h)));
  if (progressFill) {
    const pctScroll = Math.min(100, Math.max(100 / scenes.length, ((deck.scrollTop + h) / (scenes.length * h)) * 100));
    progressFill.style.width = pctScroll.toFixed(2) + '%';
  }
  if (performance.now() < programmaticLockUntil) return;
  clearTimeout(scrollDebounce);
  scrollDebounce = setTimeout(() => {
    if (approx !== state.scene) activateScene(approx);
  }, 55);
}, { passive: true });

// Touch swipe up on locked Cover prompts consent modal immediately on mobile!
let touchStartY = 0;
deck.addEventListener('touchstart', e => {
  if (e.touches && e.touches.length) touchStartY = e.touches[0].clientY;
}, { passive: true });
deck.addEventListener('touchend', e => {
  if (consented) return;
  if (tocSheet.classList.contains('open') || posterSheet.classList.contains('open') || consentSheet.classList.contains('open')) return;
  const endY = e.changedTouches && e.changedTouches.length ? e.changedTouches[0].clientY : touchStartY;
  if (touchStartY - endY > 42) {
    promptConsent({ type: 'scene', index: 1 });
  }
}, { passive: true });

// Balanced mouse-wheel & trackpad paging: ignores tiny twitches, absorbs touchpad inertia, 1 gesture = 1 screen!
let wheelLockUntil = 0;
let wheelAccum = 0;
let wheelResetTimer = 0;
let lastWheelTime = 0;
let lastWheelAbs = 0;
let wheelGestureLocked = false;

deck.addEventListener('wheel', e => {
  if (tocSheet.classList.contains('open') || posterSheet.classList.contains('open') || consentSheet.classList.contains('open')) return;
  const now = performance.now();
  const absY = Math.abs(e.deltaY);
  if (absY < 4) return;
  if (!consented) {
    if (e.deltaY > 28) {
      e.preventDefault();
      promptConsent({ type: 'scene', index: 1 });
    }
    return;
  }
  e.preventDefault();

  // Detect fresh gesture after a brief pause (> 200ms) or a sharp re-acceleration
  const gap = now - lastWheelTime;
  const isNewImpulse = gap > 200 || (gap > 60 && absY > lastWheelAbs * 1.45 + 18);
  if (isNewImpulse && now >= wheelLockUntil) {
    wheelGestureLocked = false;
    wheelAccum = 0;
  }
  lastWheelTime = now;
  lastWheelAbs = absY;

  if (now < wheelLockUntil || wheelGestureLocked) return;

  // Normalize line/page wheel modes to pixels and accumulate until deliberate threshold (85px)
  const deltaPx = e.deltaMode === 1 ? e.deltaY * 32 : (e.deltaMode === 2 ? e.deltaY * 300 : e.deltaY);
  if ((wheelAccum > 0 && deltaPx < 0) || (wheelAccum < 0 && deltaPx > 0)) wheelAccum = 0;
  wheelAccum += deltaPx;
  clearTimeout(wheelResetTimer);
  wheelResetTimer = setTimeout(() => { wheelAccum = 0; wheelGestureLocked = false; }, 190);

  if (Math.abs(wheelAccum) < 85) return;

  const dir = wheelAccum > 0 ? 1 : -1;
  wheelAccum = 0;
  wheelGestureLocked = true;
  wheelLockUntil = now + 820;
  goTo(state.scene + dir);
}, { passive: false });

window.addEventListener('keydown', e => {
  if (launchState === 'waiting' || launchState === 'closing') {
    if (['Enter', ' ', 'ArrowDown', 'PageDown'].includes(e.key)) {
      e.preventDefault();
      finishLaunchReveal();
    }
    return;
  }
  if (tocSheet.classList.contains('open') || posterSheet.classList.contains('open') || consentSheet.classList.contains('open')) {
    if (e.key === 'Escape') {
      tocSheet.classList.remove('open');
      posterSheet.classList.remove('open');
      consentSheet.classList.remove('open');
    }
    return;
  }
  if (['ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); goTo(state.scene + 1); }
  else if (['ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); goTo(state.scene - 1); }
  else if (e.key === 'Home') { e.preventDefault(); goTo(0); }
  else if (e.key === 'End') { e.preventDefault(); goTo(scenes.length - 1); }
});

window.addEventListener('hashchange', () => {
  const n = Number(location.hash.slice(1));
  if (Number.isInteger(n) && n >= 1 && n <= scenes.length && n - 1 !== state.scene) {
    if (n > 1 && !promptConsent({ type: 'scene', index: n - 1 })) return;
    goTo(n - 1, true, true);
  }
});

function openToc() {
  if (!promptConsent({ type: 'toc' })) return;
  const grid = document.querySelector('#toc-grid');
  grid.innerHTML = sceneDefs.map(([title, sub], i) =>
    `<button class="toc-item ${i === state.scene ? 'current' : ''}" data-toc-jump="${i}">
      <i>${pad(i + 1)} / ${pad(sceneDefs.length)}</i>
      <b>${esc(title)}</b>
      <small>${esc(sub)}</small>
    </button>`
  ).join('');
  tocSheet.classList.add('open');
}

function renderPosterHeroPicker() {
  const wrap = document.querySelector('#poster-heroes');
  if (!wrap) return;
  wrap.innerHTML = heroes.slice(0, 5).map((h, i) =>
    `<button type="button" class="poster-hero-btn ${i === state.posterHeroIdx ? 'active' : ''}" data-poster-hero="${i}" title="${esc(h.name)}">${artImg(h.key, h.name, true)}</button>`
  ).join('');
}

let currentPosterDataUrl = '';
async function refreshPoster() {
  const box = document.querySelector('#poster-preview');
  const dlBtn = document.querySelector('#poster-save');
  box.innerHTML = '<span style="font-size:13px;opacity:0.75">正在油印高清海报…</span>';
  dlBtn.disabled = true;
  currentPosterDataUrl = await renderCinemaPoster(state.showName, state.posterTpl, state.posterHeroIdx);
  const img = new Image();
  img.src = currentPosterDataUrl;
  img.alt = '2026 海斗特刊高清海报';
  box.replaceChildren(img);
  dlBtn.disabled = false;
}

function updateSoundUI() {
  const on = CinemaAudio.isEnabled();
  soundBtn.classList.toggle('active', on);
  soundBtn.setAttribute('aria-pressed', String(on));
}

document.addEventListener('click', e => {
  const el = e.target.closest('button');
  if (!el) {
    if (e.target === tocSheet) tocSheet.classList.remove('open');
    if (e.target === posterSheet) posterSheet.classList.remove('open');
    if (e.target === consentSheet) consentSheet.classList.remove('open');
    return;
  }
  if ('agreeConsent' in el.dataset) {
    if (consentCheck && !consentCheck.checked) {
      if (consentWarn) consentWarn.textContent = '请先勾选上方的确认框，再继续开启年度报告';
      consentBox?.classList.remove('is-shake');
      void consentBox?.offsetWidth;
      consentBox?.classList.add('is-shake');
      CinemaAudio.chime('tick');
      return;
    }
    consentSheet.classList.remove('open');
    saveConsent();
    setConsent(true);
    CinemaAudio.start();
    updateSoundUI();
    const act = pendingAction || { type: 'launch', index: 1 };
    pendingAction = null;
    if (act.type === 'toc') openToc();
    else if (act.type === 'poster') { renderPosterHeroPicker(); posterSheet.classList.add('open'); refreshPoster(); }
    else if (act.type === 'launch') playLaunchSequence(act.index ?? 1);
    else goTo(act.index ?? 1, true);
    return;
  }
  if ('start' in el.dataset) {
    if (!promptConsent({ type: 'launch', index: 1 })) return;
    CinemaAudio.start();
    updateSoundUI();
    playLaunchSequence(1);
    return;
  }
  if ('replay' in el.dataset) {
    heroRoulettePlayed = false;
    state.revealed.clear();
    scenes.forEach((sc, idx) => { if (idx > 0) sc.classList.remove('is-seen', 'is-unveiled'); });
    ['#hero-veil', '#peak-veil', '#nemesis-veil', '#aug-veil', '#luck-veil'].forEach(sel => document.querySelector(sel)?.classList.remove('done'));
    document.querySelector('#hero-roulette')?.classList.add('done');
    goTo(0);
    return;
  }
  if ('reveal' in el.dataset) {
    const kind = el.dataset.reveal;
    state.revealed.add(kind);
    if (kind === 'hero') {
      document.querySelector('#hero-veil')?.classList.add('done');
      document.querySelector('.s-protag')?.classList.add('is-unveiled');
      runHeroRoulette(true);
    } else if (kind === 'peak') {
      const sc = document.querySelector('.s-peak');
      document.querySelector('#peak-veil')?.classList.add('done');
      sc?.classList.add('is-unveiled');
      CinemaAudio.chime('reveal');
      if (sc) runCountUps(sc);
    } else if (kind === 'nemesis') {
      document.querySelector('#nemesis-veil')?.classList.add('done');
      document.querySelector('.s-villain')?.classList.add('is-unveiled');
      CinemaAudio.chime('reveal');
    } else if (kind === 'aug') {
      document.querySelector('#aug-veil')?.classList.add('done');
      document.querySelector('.s-blueprint')?.classList.add('is-unveiled');
      CinemaAudio.chime('reveal');
    } else if (kind === 'luck') {
      document.querySelector('#luck-veil')?.classList.add('done');
      document.querySelector('.s-luck')?.classList.add('is-unveiled');
      CinemaAudio.chime('reveal');
    }
    return;
  }
  if ('jumpEnd' in el.dataset) { goTo(scenes.length - 1); return; }
  if ('jump' in el.dataset) { goTo(Number(el.dataset.jump)); return; }
  if ('tocJump' in el.dataset) { tocSheet.classList.remove('open'); goTo(Number(el.dataset.tocJump)); return; }
  if (el.id === 'sound-btn') { CinemaAudio.toggle(); updateSoundUI(); return; }
  if (el.id === 'toc-btn') { openToc(); return; }
  if ('closeSheet' in el.dataset) {
    tocSheet.classList.remove('open');
    posterSheet.classList.remove('open');
    consentSheet.classList.remove('open');
    return;
  }

  // Screen 02: 12-month flat bar select
  if ('month' in el.dataset) {
    state.selectedMonth = Number(el.dataset.month);
    CinemaAudio.chime('tick');
    deck.querySelectorAll('.f12-col').forEach((c, idx) => c.classList.toggle('is-active', idx === state.selectedMonth));
    const sel = months[state.selectedMonth];
    const det = document.querySelector('#dossier-month-detail');
    if (det && sel) {
      det.innerHTML = `<b>${sel.label}</b> · ${sel.games ? `${sel.games} 局（${sel.wins} 胜 · 胜率 ${sel.rate}）` : '本月戒网成功'} · 秒开 ${sel.replays} 次`;
    }
    return;
  }

  // Screen 05: Protagonist cast switch
  if ('pickHero' in el.dataset) {
    state.heroIdx = Number(el.dataset.pickHero);
    CinemaAudio.chime('flip');
    const h = heroes[state.heroIdx] || heroes[0];
    const backdrop = document.querySelector('#hero-backdrop');
    if (backdrop) {
      backdrop.innerHTML = artImg(heroSplashKey(h, 'cat', 'battle'), h.name, true);
      backdrop.classList.remove('is-switching');
      void backdrop.offsetWidth;
      backdrop.classList.add('is-switching');
    }
    document.querySelector('#hero-code').textContent = 'MAIN CAST · ' + (h.key || 'MVP').toUpperCase();
    document.querySelector('#hero-name').textContent = h.name;
    document.querySelector('#hero-medal').innerHTML = `<strong>${h.games} 局</strong><span>胜率 <b>${h.rate}</b> · ${h.wins} 胜 · KDA ${kdaStr(h.rows)}</span>`;
    deck.querySelectorAll('[data-pick-hero]').forEach((b, i) => b.classList.toggle('active', i === state.heroIdx));
    return;
  }

  // Screen 11: Full Hextech Augment Archive (filter by tier, sort by games/winrate, paginate all augments, spotlight any)
  if ('augTier' in el.dataset || 'augSort' in el.dataset || 'augItem' in el.dataset || 'augPage' in el.dataset) {
    if ('augTier' in el.dataset) {
      state.augTier = el.dataset.augTier;
      state.augPage = 0;
      state.augId = 0;
    } else if ('augSort' in el.dataset) {
      state.augSort = el.dataset.augSort;
      state.augPage = 0;
    } else if ('augPage' in el.dataset) {
      state.augPage = Math.max(0, Number(el.dataset.augPage) || 0);
    } else {
      state.augId = Number(el.dataset.augItem);
    }
    CinemaAudio.chime('tick');
    const ab = document.querySelector('#aug-body');
    ab.innerHTML = renderAugmentArchive();
    hydrateContainerImages(ab);
    return;
  }

  // Screen 12: Core Item Arsenal
  if ('gearHero' in el.dataset || 'gearItem' in el.dataset) {
    if ('gearHero' in el.dataset) {
      state.gearHero = Number(el.dataset.gearHero);
      const fh = heroById(state.gearHero);
      const list = fh ? itemRanks(fh.rows) : equipment;
      state.gearId = list[0]?.id || 0;
    } else {
      state.gearId = Number(el.dataset.gearItem);
    }
    CinemaAudio.chime('tick');
    const ab = document.querySelector('#armory-body');
    ab.innerHTML = renderArsenalList();
    hydrateContainerImages(ab);
    return;
  }

  // Screen 13: Tear partner hazard tape
  if ('unseal' in el.dataset) {
    state.partnerRevealed = true;
    el.classList.add('torn');
    CinemaAudio.chime('peel');
    return;
  }

  // Poster Studio
  if ('openPoster' in el.dataset) {
    if (!promptConsent({ type: 'poster' })) return;
    CinemaAudio.chime('flip');
    renderPosterHeroPicker();
    posterSheet.classList.add('open');
    refreshPoster();
    return;
  }
  if ('posterTpl' in el.dataset) {
    state.posterTpl = el.dataset.posterTpl;
    posterSheet.querySelectorAll('[data-poster-tpl]').forEach(b => b.classList.toggle('active', b.dataset.posterTpl === state.posterTpl));
    CinemaAudio.chime('tick');
    refreshPoster();
    return;
  }
  if ('posterHero' in el.dataset) {
    state.posterHeroIdx = Number(el.dataset.posterHero);
    renderPosterHeroPicker();
    CinemaAudio.chime('tick');
    refreshPoster();
    return;
  }
  if (el.id === 'poster-save' && currentPosterDataUrl) {
    const a = document.createElement('a');
    a.href = currentPosterDataUrl;
    a.download = `海斗2026年报-${state.posterTpl}.png`;
    a.click();
  }
});

document.querySelector('#poster-name-toggle')?.addEventListener('change', e => {
  state.showName = e.target.checked;
  refreshPoster();
});

(function runPreloader() {
  const pre = document.querySelector('#preloader');
  const pctEl = document.querySelector('#loader-pct');
  setConsent(readSavedConsent());
  activateScene(0, true, true);
  if (reduceMotion) {
    pre?.classList.add('done');
    return;
  }
  if (pctEl) pctEl.textContent = '100%';
  requestAnimationFrame(() => setTimeout(() => pre?.classList.add('done'), 90));
})();

}

const pre = document.querySelector('#preloader');
const preTag = document.querySelector('.loader-tag');
const deckEl = document.querySelector('#deck');
function showFallback(title, desc, ctaLabel, ctaHref, allowRetry) {
  pre?.classList.add('done');
  deckEl.innerHTML = '<section class="scene is-active is-seen" style="background:var(--ink);color:var(--paper)"><div class="pad" style="justify-content:center;align-items:center;text-align:center;gap:14px">'
    + '<div class="flat-label is-yellow" style="align-self:center">HEXTECH DATA · ISSUE #26</div>'
    + '<h2 style="margin:0;font-family:var(--font-display);font-size:clamp(34px,7vw,56px);font-weight:400">' + title + '</h2>'
    + '<p style="margin:0;max-width:360px;font-size:15px;color:var(--muted-dark)">' + desc + '</p>'
    + '<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:12px">'
    + (allowRetry ? '<button type="button" class="flat-btn is-lime" id="annual-retry-btn">重新加载 ↻</button>' : '')
    + '<a class="flat-btn ' + (allowRetry ? 'is-dark-alt' : 'is-lime') + '" href="' + ctaHref + '">' + ctaLabel + '</a>'
    + '</div></div></section>';
  document.querySelector('#annual-retry-btn')?.addEventListener('click', () => location.reload());
}
const params = new URLSearchParams(location.search);
const qs = params.get('account_id') ? ('?account_id=' + encodeURIComponent(params.get('account_id'))) : '';
async function fetchAnnualWithRetry(attempt = 1) {
  if (preTag) preTag.textContent = attempt > 1 ? 'NETWORK RETRY · 正在重试读取…' : 'LOADING 2026 DATA…';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 16000);
  try {
    const res = await fetch('/api/v2/annual/2026' + qs, {credentials: 'same-origin', cache: 'no-store', signal: ctrl.signal});
    clearTimeout(timer);
    if (res.status === 401) { showFallback('先登录海斗数据', '登录后即可开启你的 2026 全屏海斗年度特刊。', '返回首页登录 →', '/', false); return; }
    if (!res.ok) {
      if (res.status >= 500 && attempt < 2) { await new Promise(r => setTimeout(r, 700)); return fetchAnnualWithRetry(attempt + 1); }
      throw new Error('读取年度数据失败（' + res.status + '）');
    }
    const payload = await res.json();
    if (!Array.isArray(payload.matches) || !payload.matches.length) {
      showFallback('还没有 2026 年海斗战绩', '同步你的海克斯大乱斗对局后，就能生成专属年度全屏特刊。', '返回首页同步战绩 →', '/', false);
      return;
    }
    bootCinema(payload.matches, payload);
  } catch (err) {
    clearTimeout(timer);
    if (attempt < 2) { await new Promise(r => setTimeout(r, 700)); return fetchAnnualWithRetry(attempt + 1); }
    showFallback('暂时无法读取年度数据', (err && err.name === 'AbortError') ? '当前网络较慢，请点击重试。' : (err.message || '请稍后重试。'), '返回首页 →', '/', true);
  }
}
fetchAnnualWithRetry();

})();
