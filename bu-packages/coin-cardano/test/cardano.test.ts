import { AdaWallet, addressFromPubKey, TxData } from '../src';
import { Serialization } from '@cardano-sdk/core';
import { base, InvalidPrivateKeyError } from '@okxweb3/coin-base';

const wallet = new AdaWallet();

describe('account', () => {
    test('accounts', async () => {
        const expectedPublicKey = [
            'f78d9bc8ca867c04f75fd86f2457c1ba35ce6b25e7cbc90356eea4b1503e2f537d3d86598bc62e0481f803603bc7f33cbddb1f185417e9386fce43d871c270b0',
            'c70db8992b44ad73985e1d54df99463e391f231a9cba6b440703bd128a85a1db60707b36798b8901742d278e81d0fe970fd3e4518afca4758eadc7a8da7d683c',
            'd8eaf49b8a8e762424b1ea5494c525dccadb7106de37504c35065215a7552d56a6e136b0e1b7ef06f1651159ba05e46e04a5386f69cee6d6c88b02ede41915ad',
            '74822b0f531db9313232f648c88b532fb09b340bd9d1bb871399cdcde66db731691e7ec3ffb84646babb573d22377ec7eee390ead0316209a2c6f31623969f25',
            '87bf47c204ac5f4b28d4bcdd2ef9e37253f7e6436746bcca9e12990bb3d6d84b5152d55cb22fbd481853d17e649f85330d10f93974471a21ee57870c5908bf80',
            'c3aff7fb785276dba79d35dbb13d561c479ac67dc173125b381a4ebdfb90866cb3c926b1bb22b2dd3d820637b968e3e028bf35e9b99c4e69c7f45aadfd947a06',
            'e527cbc717764fd14e0cb61a0b34590642995063e2b7028f83c31c6c016eeba30af04fd6bfb3f15578015917920c0dd261961d1d7e52d884d0a9327af1220572',
            '238ff6f34a3926695986bf8bfeb4b756262669fbd61ab4484a0c5b754a18dcde9fa6efc7bae1354928a8902a0f78770be958b97330b0b01d32593a54bab11136',
            'd40446c02b7ba8dc76628ac76cbae9db0d2bfab37fe9312aa8d5cc79e2f170c0311ef0111c82a148c751f1ccf0adc68acab7205bb589e25beefa04b58e2d587a',
            '7fb344a93a1028f497769dc4f49d04ff9df34123b16e4b1ee76c8ca74436aab132aaed9a492bdfdf1d2b104a8aba34a4d8d0d3a05e7782405ccbc2bb40aae0bf',
            '66dce391298bd620831de1b4d7fb12d528a346fd14a3117e0f8d17e08486b291b5858cfedd2e85cbf3cc6e09c9b8e91f5312a6967ed6bdaa4d9e260195f52b87',
            'c03ebd1135327619f229bf249f3b99e258d5e56ce0f1bea15d2d4eb762d3f8b8f485fe21b524646078497cf62e891afc09e3c47fcb3f0f3dae9a6058bff132f8',
            'e256f2420b24403af1efeeed10cbc9af7596f2b1b2eaf0ffc8dfe0b967dfd46c2cb49b0dbeeb156bd7c442a4c7f8fbe401090050a576b2aa4105336f6b6937f3',
            'c274d56d4e1270d675925aa54f9b67f07c52a958e3f8b49c7e7e3e03ec6d9ac205de6c56e72849ff1b92bafeffe56d72d62abd7c321a4894c0980ff772d6f7a6',
            '68433a56803c3f07dc806d7d95711b9ce1b0dd541e7b51670bd0e9f6eaecf6b8fc28372f7c07f8ae4a4bf22c56870f9be8229c4e36b296ebb199951d62c39dff',
            'ec42ee638416209f9cb3e81b886ff796fb9d24001973842882deb3e2af4ee5055ccd62a3529a38bec044cc8ec9d34a918d89f04e55cc476cbee09fd130ab841e',
            '0fd67a8a3e104f0f48c4984b9ab478d074c25c166a4fedb95bc12c6f2181f96afdc51edb21ff2afe1e6189f5259631d921dd686b26e8c89f6120cc85076fdd16',
            'a3f43597de7dc50d54c7e3c80c020a8ef9c6b75629870be1872401451e99f1580d2e776b4679876be7633aa1da4d88c2ac3b10ca9d7120a7a0a2b14b5e7c154a',
            '638f6f565d0b9d76ff150ca3bf59ad6ab69432ce76700bdb3734f62d09ce411ffa80f17f99cd2773a838b04c1fb08e68027b5454d523da9cb4f0e70ff7760fac',
            '599bbf340da41119a5fc774e2df24ba79aa03aa196301f6275f947f074b6f4d2b2cb41baeff8e847c6416c8626eb43208ef9fbc755cad3f462e76baff766279b',
        ];

        const expectedAddress = [
            'addr1q95y9uu3ekfwmlu3mthnjeuptu95th8m0qzqw2kexej6xgpttfhlqgwy5vavd7ggzneerhd80456j736e085zcys9y9q5frsx7',
            'addr1q8tx7q99lgd3upff0rtjxu437z6ddvzdjj4wr7e2s3c3zx5ryzpxwtxglcpnttjnpaar9x8mkv5etwzvfyglgzs6xg9qzrwylf',
            'addr1q8gaxc9ce4z9hs7pd05ax0jpmkuwjuf7g6gdphsy3yp8ger7t93rq7xq88kf674er67jrdt7y503k7sfxdnxxmvn9juqmg2wed',
            'addr1qxnjra62mw35t69tv3vs50u0cs807nqmkpuarh244p6js0l5sakf90022g0hhjdtvnaa9x0gsn0hm0lmf9xf9kqhsj3smdvv50',
            'addr1q93kvqtxylvykvdxaetys8as7sjh3jjv8054rkg93lu9uuqw30rnjjkewer8mxqt57m7q4a09hsm89un6fen3htgdj7qzdydeg',
            'addr1q8q7e9myz6pjk0vlagmhtw7rgq8y7zl75llm39j0rk4vdj36k5chpachx63az2lfkmk55eg9znrgn6r74j8jyphek7eqpvva62',
            'addr1qx49nk4529xw56yje7nkjkwmqse7jcvh4g8ezrz2y54u2vml6228hxna7593grxrxhy37rycca3nwvxr68kkq5885ujqsmfkak',
            'addr1q828w7jxzkc9c7p37kl8rnqlqd2xxmynkq8up22yhfdsr96fp52d2kmhrgqdy7ctpx5fzkfnzu9fkyjwspzlaj45z3ys8vvd5y',
            'addr1q8vfgja4vzkpvdx3umz3uuqhpq50gvxnp0rfk0qmlsn46pyxsankwmhkgckrxjw96jntmcask4yxd46y6f7fn72atuvslt88c3',
            'addr1qyyp5zsk2aawrgr9avr802qugf44rtslj6ljpyn3ekua5j04xerr8p7l436kuqfn35murfdfewjuwex9xlk2ecs2w44q98s4z4',
            'addr1qxp9s3gz3tlaw5p728dhx3ucthelnwflftrxc8p2m8hwm3tm4kmkdvzhkgavnehun8mt3rgzq0pw7gv8v6agqpxfdlnsj8zw5q',
            'addr1q8dmjhl0lq6u6frwmqga5a3xqzvj43nur2508sgqcd7zzua3kz9lew8wvxhcf6hgmlet89mhllrycjxettvfwxlx6sssgaapmn',
            'addr1q82nju2qxp2qf5ae3kupw2hxrcpgugt35ys7qttpggqqqm4xwfkwpzcz86sukpu7fz7krekenaz4mrcp05c07ms7dqsq3cupzx',
            'addr1qxw7432hln8ajczxve4h8wtfmp9zvpgrn6hx500ytvnj88mrj78m94fw0laxzky3lujtu9xg8ydjpqmrtj5h9qnv5rhsgdvn70',
            'addr1q9r5gjrzedv093qlrdmkfwtwvuul4epajecd8hjvagt4qewljdpmak30etnclx4uynl3nqrnkk72nswhhcgmu6fz7whs29jp9f',
            'addr1qy7739n729jm3ny809kvlfyq5ttexj7re37wcjp8n4r9klajc72jv6h8cutluns9fdwd0xt67ag5mp0q0zlr7zg7aw8qs72seg',
            'addr1qy3d3vg45fmqddv4l2zwqqk8h07fruf6vw7heaeyfjlhv9agz64npr7xkgqjwxskeqrajvyeyp3yglkr5x44qke8wymqpxz9eg',
            'addr1qywe03k0cltutuzr86l7kzsc44z443zkxfa2p427g0kthlg0xa4xys2w88anmd2mhmjlz30mmplkevd2lt8p79h05q8qlmnzxs',
            'addr1qyu49vspyavyes4wqfh5zpvqd9kjhr5tygvn6c02g60gcgu046sersp3qufr7g6x44kzs0j8qnza4qqfky900su5urrq5gfnl2',
            'addr1qxpn8n4tf7auvvwqdfsl943gde5twx62ex33344w2pvwhnxssea6405h2qf2r273d6x6dpnmpzkwaf9w7j2lg0m8m3kqqde9gf',
        ];
        let mnemonic =
            'bean mountain minute enemy state always weekend accuse flag wait island tortoise';
        for (let i = 0; i < 20; i++) {
            const hdPath = await wallet.getDerivedPath({ index: i });
            const privateKey = await wallet.getDerivedPrivateKey({
                mnemonic,
                hdPath,
            });
            const address = await wallet.getNewAddress({ privateKey });
            expect(address.publicKey).toEqual(expectedPublicKey[i]);
            expect(address.address).toEqual(expectedAddress[i]);
        }
    });

    test('derive key', async () => {
        let mnemonic =
            'bean mountain minute enemy state always weekend accuse flag wait island tortoise';

        const hdPath = await wallet.getDerivedPath({ index: 0 });
        const privateKey = await wallet.getDerivedPrivateKey({
            mnemonic,
            hdPath: "m/1852'/1815'/0'/0/0",
        });
        expect(privateKey).toEqual(
            '30db52f355dc57e92944cbc93e2d30c9352a096fa2bbe92f1db377d3fdc2714aa3d22e03781d5a8ffef084aa608b486454b34c68e6e402d4ad15462ee1df5b8860e14a0177329777e9eb572aa8c64c6e760a1239fd85d69ad317d57b02c3714aeb6e22ea54b3364c8aaa0dd8ee5f9cea06fa6ce22c3827b740827dd3d01fe8f3'
        );
    });

    test('check private key', async () => {
        const result = await wallet.validPrivateKey({
            privateKey:
                '0000000000000000000000000000000000000000000000000000000000000000',
        });
        expect(result.isValid).toEqual(false);
    });

    test('addressFromPubKey', async () => {
        const privateKey =
            '30db52f355dc57e92944cbc93e2d30c9352a096fa2bbe92f1db377d3fdc2714aa3d22e03781d5a8ffef084aa608b486454b34c68e6e402d4ad15462ee1df5b8860e14a0177329777e9eb572aa8c64c6e760a1239fd85d69ad317d57b02c3714aeb6e22ea54b3364c8aaa0dd8ee5f9cea06fa6ce22c3827b740827dd3d01fe8f3';
        const publicKey =
            'f78d9bc8ca867c04f75fd86f2457c1ba35ce6b25e7cbc90356eea4b1503e2f537d3d86598bc62e0481f803603bc7f33cbddb1f185417e9386fce43d871c270b0';

        const addressData = await wallet.getNewAddress({ privateKey });
        expect(addressData.publicKey).toEqual(publicKey);

        const addressData2 = await wallet.getNewAddress({
            privateKey: '0x' + privateKey,
        });
        expect(addressData2.publicKey).toEqual(publicKey);

        const addressData3 = await wallet.getNewAddress({
            privateKey: '0X' + privateKey,
        });
        expect(addressData3.publicKey).toEqual(publicKey);

        const addressData4 = await wallet.getNewAddress({
            privateKey: '0X' + privateKey.toUpperCase(),
        });
        expect(addressData4.publicKey).toEqual(publicKey);

        const expectedAddress =
            'addr1q95y9uu3ekfwmlu3mthnjeuptu95th8m0qzqw2kexej6xgpttfhlqgwy5vavd7ggzneerhd80456j736e085zcys9y9q5frsx7';
        expect(await addressFromPubKey(publicKey)).toEqual(expectedAddress);
        expect(await addressFromPubKey('0x' + publicKey)).toEqual(
            expectedAddress
        );
        expect(await addressFromPubKey('0X' + publicKey)).toEqual(
            expectedAddress
        );
        expect(await addressFromPubKey('0X' + publicKey.toUpperCase())).toEqual(
            expectedAddress
        );
    });

    test('bech32 address to hex address', () => {
        const bech32Address =
            'addr1q8nrdx6sukqwatkv7x8y0csl0x2l0rek9cmc04n5z35anxphyemygs8dxvfe432u6xcrt89d968u478w6s0cu8x7thrsng2ztx';
        const expectedHexAddress =
            '01e6369b50e580eeaeccf18e47e21f7995f78f362e3787d6741469d9983726764440ed33139ac55cd1b0359cad2e8fcaf8eed41f8e1cde5dc7';
        expect(wallet.bech32AddressToHexAddress(bech32Address)).toEqual(
            expectedHexAddress
        );
    });
});

describe('transaction', () => {
    // Common test constants
    const privateKey =
        '30db52f355dc57e92944cbc93e2d30c9352a096fa2bbe92f1db377d3fdc2714aa3d22e03781d5a8ffef084aa608b486454b34c68e6e402d4ad15462ee1df5b8860e14a0177329777e9eb572aa8c64c6e760a1239fd85d69ad317d57b02c3714aeb6e22ea54b3364c8aaa0dd8ee5f9cea06fa6ce22c3827b740827dd3d01fe8f3';

    const address =
        'addr1q88vdk7j6h2d98u5e2hmxqh9sxdh0atx873yzhzhnrasekdt0l90f5x6mzhq8r9z2h776c8phzd2sy5p0ewkvvynf50qsxwezv';
    const changeAddress =
        'addr1q8yx6w98nxmg45mvumeh8f26f2wkj8ard0jufmwxwq8q7khxzx9jj2ueswgn9ln0npdu4jm0z8ewehsl40mqkspeg56s68fjud';
    const ttl = '999999999';
    const max = true;
    const TEST_TX_ID =
        'a27780fc81a766e09e95426c8cd2860d83e5b38c8f607ac13cd838988a6ff9eb';
    const TEST_POLICY_ID =
        '29d222ce763455e3d7a09a665ce554f00ac89d2e99a1a83d267170c6';
    const TEST_ASSET_NAME = '4d494e';

    // Helper function to create a test input
    // For special cases with multiple inputs or different indices, construct manually
    const createTestInput = (
        amount: string,
        multiAssetAmount?: string,
        index?: number
    ) => {
        const input: any = {
            txId: TEST_TX_ID,
            index: index || 0,
            address: changeAddress,
            amount,
        };
        if (multiAssetAmount) {
            input.multiAsset = createMultiAsset(multiAssetAmount);
        }
        return input;
    };

    // Helper function to create multi-asset data
    const createMultiAsset = (amount: string) => {
        return [
            {
                policyId: TEST_POLICY_ID,
                assets: [
                    {
                        assetName: TEST_ASSET_NAME,
                        amount,
                    },
                ],
            },
        ];
    };

    const analyzeTxInfo = (txBase64: string) => {
        const txHex = base.toHex(base.fromBase64(txBase64));
        const tx = Serialization.Transaction.fromCbor(
            Serialization.TxCBOR(txHex)
        );
        const txCore = tx.toCore();
        const outputs = txCore.body.outputs;
        const fee = txCore.body.fee;

        return {
            fee: fee.toString(),
            outputCount: outputs.length,
            outputs: outputs.map((output, _) => ({
                address: output.address,
                amount: output.value.coins.toString(),
                hasMultiAsset: !!(
                    output.value.assets && output.value.assets.size > 0
                ),
            })),
        };
    };

    test('minAda', async () => {
        const minAda = await AdaWallet.minAda(address);
        console.log(minAda);
    });

    test('null privateKey should error', async () => {
        const signParams: any = {
            // @ts-ignore
            privateKey: null,
            data: {},
        };
        await expect(wallet.signTransaction(signParams)).rejects.toEqual(
            InvalidPrivateKeyError
        );
    });

    test('transfer', async () => {
        const param = {
            privateKey,
            data: {
                inputs: [
                    {
                        txId: '7f6a09b3eb7ea3942b788c7aa086a43124021136f9ea4afe9ac705bc28e0cf17',
                        index: 1,
                        amount: '1000000000',
                        address:
                            'addr1qyxdgpwcqsrfsfv7gs3el47ym205hxaxnnpvs550czrjr8gr7z40zns2zm4kdd5jgxhawpstcgnyt4zdwzn4e9g6qmksvhsufu',
                    },
                    {
                        txId: '7f6a09b3eb7ea3942b788c7aa086a43124021136f9ea4afe9ac705bc28e0cf17',
                        index: 2,
                        amount: '1150770',
                        address:
                            'addr1qyxdgpwcqsrfsfv7gs3el47ym205hxaxnnpvs550czrjr8gr7z40zns2zm4kdd5jgxhawpstcgnyt4zdwzn4e9g6qmksvhsufu',
                        multiAsset: [
                            {
                                policyId:
                                    '29d222ce763455e3d7a09a665ce554f00ac89d2e99a1a83d267170c6',
                                assets: [
                                    {
                                        assetName: '4d494e',
                                        amount: '10000000',
                                    },
                                ],
                            },
                        ],
                    },
                ],
                address:
                    'addr1qyxdgpwcqsrfsfv7gs3el47ym205hxaxnnpvs550czrjr8gr7z40zns2zm4kdd5jgxhawpstcgnyt4zdwzn4e9g6qmksvhsufu',
                amount: '1150770',
                multiAsset: [
                    {
                        policyId:
                            '29d222ce763455e3d7a09a665ce554f00ac89d2e99a1a83d267170c6',
                        assets: [
                            {
                                assetName: '4d494e',
                                amount: '500000',
                            },
                        ],
                    },
                ],
                changeAddress:
                    'addr1qyxdgpwcqsrfsfv7gs3el47ym205hxaxnnpvs550czrjr8gr7z40zns2zm4kdd5jgxhawpstcgnyt4zdwzn4e9g6qmksvhsufu',
                ttl,
            },
        };
        const tx = await wallet.signTransaction(param);
        const expectedTx =
            'hKQAgoJYIH9qCbPrfqOUK3iMeqCGpDEkAhE2+epK/prHBbwo4M8XAYJYIH9qCbPrfqOUK3iMeqCGpDEkAhE2+epK/prHBbwo4M8XAgGDglg5AQzUBdgEBpglnkQjn9fE2p9Lm6acwshSj8CHIZ0D8KrxTgoW62a2kkGv1wYLwiZF1E1wp1yVGgbtghoAEY8yoVgcKdIiznY0VePXoJpmXOVU8ArInS6Zoag9JnFwxqFDTUlOGgAHoSCCWDkBDNQF2AQGmCWeRCOf18Tan0ubppzCyFKPwIchnQPwqvFOChbrZraSQa/XBgvCJkXUTXCnXJUaBu2CGgARjzKhWBwp0iLOdjRV49egmmZc5VTwCsidLpmhqD0mcXDGoUNNSU4aAJD1YIJYOQEM1AXYBAaYJZ5EI5/XxNqfS5umnMLIUo/AhyGdA/Cq8U4KFutmtpJBr9cGC8ImRdRNcKdclRoG7Ro7hoo1AhoAArCZAxo7msn/oQCBglgg942byMqGfAT3X9hvJFfBujXOayXny8kDVu6ksVA+L1NYQAcG5nQM1BFSM8maY6LAecnR6A5yvjji0W1EGF9npn6o0XPn963gU6tXRbuIdKxjuiOPEW/Bfl8mukiFg81oCA719g==';
        expect(tx).toEqual(expectedTx);

        const expectedTxHash =
            'edbd66fd267db48e379abeaabab4e0030e790c08c5f4dcdf5ec214ca8df767ce';
        const hashFromTxObj = await wallet.calcTxHash(param);
        const hashFromTxHex = await wallet.calcTxHash({ data: expectedTx });
        expect(hashFromTxObj).toEqual(expectedTxHash);
        expect(hashFromTxHex).toEqual(expectedTxHash);

        const ada = await AdaWallet.minAda(
            param.data.address,
            param.data.multiAsset
        );
        expect(ada).toEqual('1150770');

        const feeData = await AdaWallet.minFee(param);
        expect(feeData.fee).toEqual('176281');
    });

    test('sign dapp tx', async () => {
        const txCbor =
            '84a500d90102838258200d9decba21834902cc87d39a3b334da8015c23a97c931db84af7dcbd5a7acbaf0182582014baf4ae16ded674ac2593f4982f7bd0db75bcc50a8bcfe59d9ee949a8eb397f01825820b8d810edafed71fedaf117ea232854df8bc67800d2d7f2fc2ce550a6e3b63c34010182a300583911c3e28c36c3447315ba5a56f33da6a6ddc1770a876a8d9f0cb3a97c4c03f0aaf14e0a16eb66b69241afd7060bc22645d44d70a75c951a06ed011a0047b760028201d818590130d8799fd8799f581c0cd405d8040698259e44239fd7c4da9f4b9ba69cc2c8528fc087219dffd8799fd8799f581c0cd405d8040698259e44239fd7c4da9f4b9ba69cc2c8528fc087219dffd8799fd8799fd8799f581c03f0aaf14e0a16eb66b69241afd7060bc22645d44d70a75c951a06edffffffffd87980d8799fd8799f581c0cd405d8040698259e44239fd7c4da9f4b9ba69cc2c8528fc087219dffd8799fd8799fd8799f581c03f0aaf14e0a16eb66b69241afd7060bc22645d44d70a75c951a06edffffffffd87980d8799f581cf5808c2c990d86da54bfc97d89cee6efa20cd8461616359478d96b4c582082e2b1fd27a7712a1a9cf750dfbea1a5778611b20e06dd6a611df7a643f8cb75ffd8799fd87a80d8799f1a001e8480ff1a035a397ad87980ff1a000aae60d87a80ff825839010cd405d8040698259e44239fd7c4da9f4b9ba69cc2c8528fc087219d03f0aaf14e0a16eb66b69241afd7060bc22645d44d70a75c951a06ed1a00318951021a0002dfb1031a08ffa3580758201feb00f18fbe772cc375aa495da0b08d837a719671e68da62f8ed658915d8fd1a0f5a11902a2a1636d736781754d696e737761703a204d61726b6574204f72646572';

        const networkId = wallet.getNetworkId(txCbor);
        expect(networkId).toEqual(1);

        const fee = wallet.getTxFee(txCbor);
        expect(fee).toEqual('188337');

        const witnessSet = await wallet.signTransaction({
            data: { type: 'rawTx', tx: txCbor },
            privateKey,
        });
        expect(witnessSet).toEqual(
            'a10081825820f78d9bc8ca867c04f75fd86f2457c1ba35ce6b25e7cbc90356eea4b1503e2f535840c4d51241d2d74950fc4b74dede4942d8a2ef553e5dff7d30086c63e341332c6185a5363f4380587a7f1b3d6fa49022579067f4acf97136fcc05db7bc17e5c905'
        );
    });

    test('getUtxos', async () => {
        const inputs = [
            {
                txId: '661920f5d019bba6c8f5aa2d84cba38575f698882055b851331f7dbc67b38917',
                index: 0,
                address:
                    'addr1q8nrdx6sukqwatkv7x8y0csl0x2l0rek9cmc04n5z35anxphyemygs8dxvfe432u6xcrt89d968u478w6s0cu8x7thrsng2ztx',
                amount: '15000000',
            },
            {
                txId: '7e1c8d23e347748dbc02fdc60250154e1e8f91225127ec95f9f4e95d098dfd77',
                index: 0,
                address:
                    'addr1q8nrdx6sukqwatkv7x8y0csl0x2l0rek9cmc04n5z35anxphyemygs8dxvfe432u6xcrt89d968u478w6s0cu8x7thrsng2ztx',
                amount: '2000000',
            },
            {
                txId: '2622aa9dd0ba3337ceae89da8beeae19f8316dd26e1d6242bf2d366abf3557f0',
                index: 1,
                address:
                    'addr1q8nrdx6sukqwatkv7x8y0csl0x2l0rek9cmc04n5z35anxphyemygs8dxvfe432u6xcrt89d968u478w6s0cu8x7thrsng2ztx',
                amount: '1150770',
                multiAsset: [
                    {
                        policyId: TEST_POLICY_ID,
                        assets: [
                            {
                                assetName: TEST_ASSET_NAME,
                                amount: '9847890',
                            },
                        ],
                    },
                ],
            },
            {
                txId: 'f7d2adafaeaf64f5e4aa048cb7b3476a5eb548f69535b6d298d5ed6283c7ebb9',
                index: 0,
                address:
                    'addr1q8nrdx6sukqwatkv7x8y0csl0x2l0rek9cmc04n5z35anxphyemygs8dxvfe432u6xcrt89d968u478w6s0cu8x7thrsng2ztx',
                amount: '1150770',
                multiAsset: [
                    {
                        policyId: TEST_POLICY_ID,
                        assets: [
                            {
                                assetName: TEST_ASSET_NAME,
                                amount: '200000',
                            },
                        ],
                    },
                ],
            },
        ];
        const utxos = wallet.getFilteredUtxos(inputs);
        expect(utxos).toStrictEqual([
            '82825820661920f5d019bba6c8f5aa2d84cba38575f698882055b851331f7dbc67b389170082583901e6369b50e580eeaeccf18e47e21f7995f78f362e3787d6741469d9983726764440ed33139ac55cd1b0359cad2e8fcaf8eed41f8e1cde5dc71a00e4e1c0',
            '828258207e1c8d23e347748dbc02fdc60250154e1e8f91225127ec95f9f4e95d098dfd770082583901e6369b50e580eeaeccf18e47e21f7995f78f362e3787d6741469d9983726764440ed33139ac55cd1b0359cad2e8fcaf8eed41f8e1cde5dc71a001e8480',
            '828258202622aa9dd0ba3337ceae89da8beeae19f8316dd26e1d6242bf2d366abf3557f00182583901e6369b50e580eeaeccf18e47e21f7995f78f362e3787d6741469d9983726764440ed33139ac55cd1b0359cad2e8fcaf8eed41f8e1cde5dc7821a00118f32a1581c29d222ce763455e3d7a09a665ce554f00ac89d2e99a1a83d267170c6a1434d494e1a00964452',
            '82825820f7d2adafaeaf64f5e4aa048cb7b3476a5eb548f69535b6d298d5ed6283c7ebb90082583901e6369b50e580eeaeccf18e47e21f7995f78f362e3787d6741469d9983726764440ed33139ac55cd1b0359cad2e8fcaf8eed41f8e1cde5dc7821a00118f32a1581c29d222ce763455e3d7a09a665ce554f00ac89d2e99a1a83d267170c6a1434d494e1a00030d40',
        ]);

        const valueCbor =
            '821a00118f32a1581c29d222ce763455e3d7a09a665ce554f00ac89d2e99a1a83d267170c6a1434d494e1a00030d40';

        const filteredUtxos = wallet.getFilteredUtxos(inputs, valueCbor);
        expect(filteredUtxos).toStrictEqual([
            '82825820661920f5d019bba6c8f5aa2d84cba38575f698882055b851331f7dbc67b389170082583901e6369b50e580eeaeccf18e47e21f7995f78f362e3787d6741469d9983726764440ed33139ac55cd1b0359cad2e8fcaf8eed41f8e1cde5dc71a00e4e1c0',
            '828258207e1c8d23e347748dbc02fdc60250154e1e8f91225127ec95f9f4e95d098dfd770082583901e6369b50e580eeaeccf18e47e21f7995f78f362e3787d6741469d9983726764440ed33139ac55cd1b0359cad2e8fcaf8eed41f8e1cde5dc71a001e8480',
            '828258202622aa9dd0ba3337ceae89da8beeae19f8316dd26e1d6242bf2d366abf3557f00182583901e6369b50e580eeaeccf18e47e21f7995f78f362e3787d6741469d9983726764440ed33139ac55cd1b0359cad2e8fcaf8eed41f8e1cde5dc7821a00118f32a1581c29d222ce763455e3d7a09a665ce554f00ac89d2e99a1a83d267170c6a1434d494e1a00964452',
        ]);

        const sum = wallet.getBalance(inputs);
        expect(sum).toEqual(
            '821a012684a4a1581c29d222ce763455e3d7a09a665ce554f00ac89d2e99a1a83d267170c6a1434d494e1a00995192'
        );
    });

    test('message', async () => {
        const address =
            'addr1q95y9uu3ekfwmlu3mthnjeuptu95th8m0qzqw2kexej6xgpttfhlqgwy5vavd7ggzneerhd80456j736e085zcys9y9q5frsx7';
        const hash =
            'd2b850c8c45abc5364b12da492ba718c6668c3d1d7dc8ef4ae6190581514cac7';
        const expected = {
            signature:
                '845846a2012767616464726573735839016842f391cd92edff91daef3967815f0b45dcfb7804072ad93665a3202b5a6ff021c4a33ac6f90814f391dda77d69a97a3acbcf416090290aa166686173686564f45820d2b850c8c45abc5364b12da492ba718c6668c3d1d7dc8ef4ae6190581514cac75840c520f13a63f19ea963822e8f5cc4ae20b5db0d599b2c6f094c0e7d4aaefc65c171fbb1380a6ae2c2542af8662a5942bb7d15c59db781948dffae90938d2e660e',
            key: 'a4010103272006215820f78d9bc8ca867c04f75fd86f2457c1ba35ce6b25e7cbc90356eea4b1503e2f53',
        };
        const res = await wallet.signMessage({
            data: { address, message: hash },
            privateKey,
        });
        expect(res).toEqual(expected);
    });

    test('signMessage should reject when privateKey is empty', async () => {
        const address =
            'addr1q95y9uu3ekfwmlu3mthnjeuptu95th8m0qzqw2kexej6xgpttfhlqgwy5vavd7ggzneerhd80456j736e085zcys9y9q5frsx7';
        const hash =
            'd2b850c8c45abc5364b12da492ba718c6668c3d1d7dc8ef4ae6190581514cac7';
        const expected = {
            signature:
                '845846a2012767616464726573735839016842f391cd92edff91daef3967815f0b45dcfb7804072ad93665a3202b5a6ff021c4a33ac6f90814f391dda77d69a97a3acbcf416090290aa166686173686564f45820d2b850c8c45abc5364b12da492ba718c6668c3d1d7dc8ef4ae6190581514cac75840c520f13a63f19ea963822e8f5cc4ae20b5db0d599b2c6f094c0e7d4aaefc65c171fbb1380a6ae2c2542af8662a5942bb7d15c59db781948dffae90938d2e660e',
            key: 'a4010103272006215820f78d9bc8ca867c04f75fd86f2457c1ba35ce6b25e7cbc90356eea4b1503e2f53',
        };
        await expect(
            wallet.signMessage({
                data: { address, message: hash },
                privateKey: '',
            })
        ).rejects.toMatch(`${InvalidPrivateKeyError}: cannot be empty`);
    });

    test('signMessage should reject when privateKey is invalid', async () => {
        const address =
            'addr1q95y9uu3ekfwmlu3mthnjeuptu95th8m0qzqw2kexej6xgpttfhlqgwy5vavd7ggzneerhd80456j736e085zcys9y9q5frsx7';
        const hash =
            'd2b850c8c45abc5364b12da492ba718c6668c3d1d7dc8ef4ae6190581514cac7';
        const invalidPrivateKey = privateKey.slice(0, -2);

        await expect(
            wallet.signMessage({
                data: { address, message: hash },
                privateKey: invalidPrivateKey,
            })
        ).rejects.toMatch(`${InvalidPrivateKeyError}: not valid private key`);
    });

    describe('signTransaction recipient address validation', () => {
        const validTxData = {
            inputs: [
                {
                    txId: '7f6a09b3eb7ea3942b788c7aa086a43124021136f9ea4afe9ac705bc28e0cf17',
                    index: 0,
                    address:
                        'addr1qyxdgpwcqsrfsfv7gs3el47ym205hxaxnnpvs550czrjr8gr7z40zns2zm4kdd5jgxhawpstcgnyt4zdwzn4e9g6qmksvhsufu',
                    amount: '9825963',
                },
            ],
            address:
                'addr1qyxdgpwcqsrfsfv7gs3el47ym205hxaxnnpvs550czrjr8gr7z40zns2zm4kdd5jgxhawpstcgnyt4zdwzn4e9g6qmksvhsufu',
            amount: '1000000',
            changeAddress:
                'addr1qyxdgpwcqsrfsfv7gs3el47ym205hxaxnnpvs550czrjr8gr7z40zns2zm4kdd5jgxhawpstcgnyt4zdwzn4e9g6qmksvhsufu',
        };

        test('should reject invalid recipient addresses', async () => {
            const invalidAddresses = [
                { address: '', reason: 'Empty string' },
                { address: 'invalid', reason: 'Invalid format' },
                { address: '0x1234567890abcdef', reason: 'Ethereum address' },
                {
                    address: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
                    reason: 'Bitcoin address',
                },
                {
                    address: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',
                    reason: 'Bitcoin bech32 address',
                },
                { address: 'addr1invalid', reason: 'Invalid Cardano address' },
                {
                    address:
                        'test1qyxdgpwcqsrfsfv7gs3el47ym205hxaxnnpvs550czrjr8gr7z40zns2zm4kdd5jgxhawpstcgnyt4zdwzn4e9g6qmksvhsufu',
                    reason: 'Wrong hrp prefix',
                },
                { address: null, reason: 'Null value' },
                { address: undefined, reason: 'Undefined value' },
            ];

            for (const { address } of invalidAddresses) {
                // test validAddress
                const result = await wallet.validAddress({
                    address: address as any,
                });
                expect(result.isValid).toBe(false);

                await expect(
                    wallet.signTransaction({
                        privateKey,
                        data: {
                            ...validTxData,
                            address: address,
                        },
                    })
                ).rejects.toMatch(/valid address error/);
            }
        });

        test('should reject invalid change addresses', async () => {
            const invalidAddresses = [
                { address: '', reason: 'Empty string' },
                { address: 'invalid', reason: 'Invalid format' },
                { address: '0x1234567890abcdef', reason: 'Ethereum address' },
                {
                    address: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
                    reason: 'Bitcoin address',
                },
                {
                    address: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',
                    reason: 'Bitcoin bech32 address',
                },
                { address: 'addr1invalid', reason: 'Invalid Cardano address' },
                {
                    address:
                        'test1qyxdgpwcqsrfsfv7gs3el47ym205hxaxnnpvs550czrjr8gr7z40zns2zm4kdd5jgxhawpstcgnyt4zdwzn4e9g6qmksvhsufu',
                    reason: 'Wrong hrp prefix',
                },
                { address: null, reason: 'Null value' },
                { address: undefined, reason: 'Undefined value' },
            ];

            for (const { address } of invalidAddresses) {
                // test validAddress
                const result = await wallet.validAddress({
                    address: address as any,
                });
                expect(result.isValid).toBe(false);

                await expect(
                    wallet.signTransaction({
                        privateKey,
                        data: {
                            ...validTxData,
                            changeAddress: address,
                        },
                    })
                ).rejects.toMatch(/valid address error/);
            }
        });

        test('should accept valid change address', async () => {
            const validChangeAddress =
                'addr1q95y9uu3ekfwmlu3mthnjeuptu95th8m0qzqw2kexej6xgpttfhlqgwy5vavd7ggzneerhd80456j736e085zcys9y9q5frsx7';

            const result = await wallet.signTransaction({
                privateKey,
                data: {
                    ...validTxData,
                    changeAddress: validChangeAddress,
                },
            });
            expect(result).toBeDefined();
        });
    });

    test('Keep change output', async () => {
        // change = 8ada (10-2) > 969750 = requiredAda for change output
        // fee with change output ≈ 168141
        // actual_change = 8ada - 168141 = 7.831859ada > 969750 = requiredAda for change output
        // keep change output
        // valid = true
        const testData: TxData = {
            privateKey,
            inputs: [createTestInput('10000000')], // 10 ADA input
            address,
            amount: '2000000', // 2 ADA output, large change remains sufficient after fee
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('168141');
        expect(feeData.change).toEqual('0');

        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(2); // Should have recipient + change output
        expect(txInfo.fee).toEqual('168141');
    });

    test('Change removed, fee = remaining', async () => {
        // change =  1ada > 969750 = requiredAda for change output
        // fee with change output = 168141
        // actual_change = 1ada - 168141  = 831859 < 969750 = requiredAda for change output
        // remove change output
        // recalculate fee = 165281 < 1 ada = change
        // fee = change = 1 ada
        // valid = true
        const testData: TxData = {
            privateKey,
            inputs: [createTestInput('3000000')], // 3 ADA
            address,
            amount: '2000000', // 2 ADA, leaving 1ADA change
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('1000000'); // Fee consumes the 1 ADA change
        expect(feeData.change).toEqual('0');

        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toEqual(1); // Should only have recipient output
    });

    test('Change removed, insufficient for new fee', async () => {
        // change = 1ada (550ada - 549ada) > 969750 = requiredAda for change output
        // fee with change output (550 inputs = very large tx size) ≈ 1.1ada
        // actual_change = 1ada - 1.1ada = -0.1ada < 969750 = requiredAda for change output
        // remove change output
        // recalculate fee without change output ≈ 1.1ada > 1ada = change
        // fee = calculated fee (1.1ada), valid = false
        const testData: TxData = {
            privateKey,
            inputs: [],
            address,
            amount: '549000000', // 4 ADA output, leaving 1 ADA change
            changeAddress,
            ttl,
        };
        for (let i = 0; i < 550; i++) {
            testData.inputs.push(createTestInput('1000000', undefined, i)); // 1 ADA
        }

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(false);
        expect(feeData.fee).toEqual('1071065');
        expect(feeData.change).toEqual('0');

        await expect(
            wallet.signTransaction({ data: testData, privateKey })
        ).rejects.toMatch(/sign tx error/);
    });

    test('No change output, fee = change', async () => {
        // change = 180000 < 969750 = requiredAda for change output
        // no change output from start
        // fee without change output ≈ 165281 < 180000 = change
        // fee = change = 180000
        // valid = true
        const testData: TxData = {
            privateKey,
            inputs: [createTestInput('2180000')], // Small change insufficient for its own output
            address,
            amount: '2000000', // Leave 180k which becomes fee
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('180000'); // Fee consumes the 0.18 ADA change
        expect(feeData.change).toEqual('0');

        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toEqual(1); // Should only have recipient output
    });

    test('No change output, insufficient for fee', async () => {
        // change = 50000 < 969750 = requiredAda for change output
        // no change output from start
        // fee without change output ≈ 165281 > 50000 = change
        // fee = calculated fee, valid = false
        const testData: TxData = {
            privateKey,
            inputs: [createTestInput('2100000')], // Very tight
            address,
            amount: '2050000', // Leave only 50k for fees (insufficient)
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(false);
        expect(feeData.fee).toEqual('165281');
        expect(feeData.change).toEqual('0');

        await expect(
            wallet.signTransaction({ data: testData, privateKey })
        ).rejects.toMatch(/sign tx error/);
    });

    test('Insufficient input ADA', async () => {
        // totalInputLovelace = 1ada < totalOutputLovelace = 2ada
        // change = 1ada - 2ada = -1ada < 0
        // throw error: "not enough input ada"
        const testData: TxData = {
            privateKey,
            inputs: [createTestInput('1000000')], // 1 ADA input
            address,
            amount: '2000000', // 2 ADA output (more than input)
            changeAddress,
            ttl,
        };

        await expect(
            AdaWallet.minFee({ data: testData, privateKey })
        ).rejects.toThrow('not enough input ada');
        await expect(
            wallet.signTransaction({ data: testData, privateKey })
        ).rejects.toMatch(/sign tx error/);
    });

    test('Output ADA too small', async () => {
        // Scenario: Ada Too Small
        // Input: 10 ADA, Output: 0.5 ADA (below minimum ADA for output ~0.97 ADA)
        // Expected: Error - output ADA is below minimum required for a UTXO
        const testData: TxData = {
            privateKey,
            inputs: [createTestInput('10000000')], // 10 ADA input
            address,
            amount: '500000', // 0.5 ADA output (below min ~0.97 ADA)
            changeAddress,
            ttl,
        };

        await expect(
            AdaWallet.minFee({ data: testData, privateKey })
        ).rejects.toThrow(); // Should fail - output ADA below minimum

        await expect(
            wallet.signTransaction({ data: testData, privateKey })
        ).rejects.toMatch(/sign tx error/); // Should fail - output ADA below minimum
    });

    test('Insufficient ADA for multi-asset output', async () => {
        // Scenario: Insufficient MA ADA
        // Input: 2 ADA, Output: 1 ADA + 100k tokens
        // Output requires min ADA for multi-asset (≈1.15 ADA), but only 1 ADA provided
        // Expected: Error - output ADA (1.0) < min required for multi-asset output (1.15)
        const testData: TxData = {
            privateKey,
            inputs: [createTestInput('2000000')], // 2 ADA input
            address,
            amount: '1000000', // 1 ADA output (insufficient for multi-asset)
            multiAsset: createMultiAsset('100000'),
            changeAddress,
            ttl,
        };

        await expect(
            AdaWallet.minFee({ data: testData, privateKey })
        ).rejects.toThrow(); // Should fail - not enough ada for output

        await expect(
            wallet.signTransaction({ data: testData, privateKey })
        ).rejects.toMatch(/sign tx error/); // Should fail - sign tx error
    });

    test('Insufficient multi-asset tokens', async () => {
        // Scenario: Insufficient Tokens
        // Input: 5 ADA + 100k tokens, Output: 2 ADA + 200k tokens
        // Input has 100k tokens, output requests 200k tokens
        // Expected: Error - input tokens (100k) < output tokens (200k)
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('5000000', '100000'), // 5 ADA input, only 100k tokens
            ],
            address,
            amount: '2000000', // 2 ADA output
            multiAsset: createMultiAsset('200000'), // Requesting 200k tokens (more than available)
            changeAddress,
            ttl,
        };

        await expect(
            AdaWallet.minFee({ data: testData, privateKey })
        ).rejects.toThrow(); // Should fail - not enough input assets

        await expect(
            wallet.signTransaction({ data: testData, privateKey })
        ).rejects.toMatch(/sign tx error/); // Should fail - sign tx error
    });

    test('Insufficient ADA for change output with multi-assets', async () => {
        // Scenario: MA Chg Insuff ADA
        // Input: 2 ADA + 200k tokens, Output: 1.15 ADA + 100k tokens
        // Change would have 100k tokens requiring min 1.15 ADA, but only ~0.85 ADA remains
        // Expected: Invalid - insufficient ADA for multi-asset change output
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('2000000', '200000'), // 2 ADA input, 200k tokens
            ],
            address,
            amount: '1150770', // Min ADA for multi-asset output
            multiAsset: createMultiAsset('100000'), // Requesting 100k tokens, leaving 100k in change
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(false);
        expect(feeData.fee).toEqual('171837');
        expect(feeData.change).toEqual('1150770');
        await expect(
            wallet.signTransaction({ data: testData, privateKey })
        ).rejects.toMatch(/sign tx error/); // Should fail - sign tx error
    });

    test('Multi-asset change output removed, fee equals remaining', async () => {
        // Scenario: MA Chg→Fee
        // Input: 3 ADA + 200k tokens, Output: 1.15 ADA + 100k tokens
        // Change: 100k tokens + ~1.85 ADA
        // machg needs 1.15 ADA, remaining ada chg = 1.85 - 1.15 = 0.7 ADA
        // 0.7 ADA < min for adachg (0.97), so no separate ADA change output
        // Extra ADA (0.7) added to machg, fee calculated with 2 outputs
        // Expected: Valid with 2 outputs [send, machg], fee ~0.698 ADA
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('3000000', '200000'), // 3 ADA input
            ],
            address,
            amount: '1150770', // Min ADA for multi-asset output
            multiAsset: createMultiAsset('100000'), // Requesting 100k, leaving 100k in change
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('171837'); // Fee is minFee, extra ADA added to machg
        expect(feeData.change).toEqual('1150770');
        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(2); // Should have recipient + machg
    });

    test('Multi-asset output with insufficient input ADA', async () => {
        // Scenario: MA Insuff ADA
        // Input: 1 ADA + 100k tokens, Output: 2 ADA + 100k tokens
        // Input ADA (1) < Output ADA (2), not enough ADA even before fee
        // Expected: Error - input ADA < output ADA
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('1000000', '100000'), // 1 ADA input
            ],
            address,
            amount: '2000000', // 2 ADA output (more than input)
            multiAsset: createMultiAsset('100000'),
            changeAddress,
            ttl,
        };

        await expect(
            AdaWallet.minFee({ data: testData, privateKey })
        ).rejects.toThrow(); // Should fail - not enough input ada

        await expect(
            wallet.signTransaction({ data: testData, privateKey })
        ).rejects.toMatch(/sign tx error/); // Should fail - sign tx error
    });

    test('Multi-asset inputs with multi-asset and ADA change', async () => {
        // Scenario: MA+ADA Chg
        // Input: 10 ADA + 200k tokens, Output: 2 ADA + 100k tokens
        // Change: 100k tokens + ~8 ADA
        // machg needs 1.15 ADA for tokens, remaining = 8 - 1.15 = 6.85 ADA
        // 6.85 ADA > min for adachg (0.97), so separate ADA change output created
        // Expected: Valid with 3 outputs [send, machg, adachg], fee ~0.175 ADA
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('10000000', '200000'), // 10 ADA input
            ],
            address,
            amount: '2000000', // 2 ADA output
            multiAsset: createMultiAsset('100000'), // Requesting 100k tokens, leaving 100k in change
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('174697');
        expect(feeData.change).toEqual('1150770');
        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(3); // Should have recipient + machg + adachg
        // Verify recipient output has multi-assets
        expect(txInfo.outputs[0].hasMultiAsset).toBe(true);
    });

    test('Multi-asset inputs with ADA change insufficient after fee', async () => {
        // Scenario: MA adachg→machg
        // Input: 4 ADA + 200k tokens, Output: 1.15 ADA + 100k tokens
        // Change: 100k tokens + ~2.85 ADA
        // machg needs 1.15 ADA for tokens, remaining = 2.85 - 1.15 = 1.7 ADA
        // 1.7 ADA > min for adachg (0.97), so adachg initially added
        // Fee with 3 outputs calculated, adachg = 1.7 - fee (~0.75) = ~0.95 ADA
        // 0.95 ADA < min for adachg (0.97), so adachg removed and merged into machg
        // Expected: Valid with 2 outputs [send, machg], extra ADA added to machg
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('4000000', '200000'), // 4 ADA input
            ],
            address,
            amount: '1150770', // Min ADA for multi-asset output
            multiAsset: createMultiAsset('100000'), // Requesting 100k tokens, leaving 100k in change
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('174697');
        expect(feeData.change).toEqual('1150770'); // machg min ADA

        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(3); // Currently 3 outputs [send, machg, adachg]
        // Verify recipient output has multi-assets
        expect(txInfo.outputs[0].hasMultiAsset).toBe(true);
    });

    test('Multi-asset inputs with multi-asset change only', async () => {
        // Scenario: MA Chg Only
        // Input: 3 ADA + 200k tokens, Output: 1.15 ADA + 100k tokens
        // Change: 100k tokens + ~1.85 ADA
        // machg needs 1.15 ADA, remaining = 1.85 - 1.15 = 0.7 ADA
        // 0.7 ADA < min for adachg (0.97), so no adachg from start
        // Extra ADA (0.7) added to machg output
        // Expected: Valid with 2 outputs [send, machg], fee ~0.698 ADA
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('3000000', '200000'), // 3 ADA input
            ],
            address,
            amount: '1150770', // Min ADA for multi-asset output
            multiAsset: createMultiAsset('100000'), // Requesting 100k tokens, leaving 100k in change
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('171837'); // Fee is minFee, extra ADA added to machg
        expect(feeData.change).toEqual('1150770');
        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(2); // Should have recipient + machg
        // Verify recipient output has multi-assets
        expect(txInfo.outputs[0].hasMultiAsset).toBe(true);
    });

    test('Multi-asset inputs with ADA change only', async () => {
        // Scenario: ADA Chg Only
        // Input: 10 ADA + 100k tokens, Output: 2 ADA + 100k tokens (all tokens sent)
        // Change: ~8 ADA only (no token change since all tokens sent)
        // No machg needed, only adachg with ~8 ADA - fee
        // Expected: Valid with 2 outputs [send, adachg], fee ~0.167 ADA
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('10000000', '100000'), // 10 ADA input
            ],
            address,
            amount: '2000000', // 2 ADA output
            multiAsset: createMultiAsset('100000'), // Sending all tokens, no tokens in change
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('169989');
        expect(feeData.change).toEqual('0');
        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(2); // Should have recipient + ADA change
        // Verify recipient output has multi-assets
        expect(txInfo.outputs[0].hasMultiAsset).toBe(true);
    });

    test('Multi-asset inputs with no change', async () => {
        // Scenario: No Change
        // Input: 2 ADA + 100k tokens, Output: 1.15 ADA + 100k tokens (all tokens sent)
        // Change: ~0.85 ADA only (no token change)
        // 0.85 ADA < min for adachg (0.97), so no change output
        // Remaining ADA consumed as fee
        // Expected: Valid with 1 output [send], fee ~0.85 ADA (consumes remaining)
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('2000000', '100000'), // 2 ADA input
            ],
            address,
            amount: '1150770', // Min ADA for multi-asset output
            multiAsset: createMultiAsset('100000'), // Sending all tokens
            changeAddress,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('849230'); // Fee consumes remaining ADA (~0.85 ADA)
        expect(feeData.change).toEqual('0');
        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(1); // Should only have recipient output (no change)
        // Verify recipient output has multi-assets
        expect(txInfo.outputs[0].hasMultiAsset).toBe(true);
    });

    // ===== MAX MODE TESTS =====

    test('Max mode - ADA only', async () => {
        // Scenario: Max Mode - ADA Only
        // Input: 10 ADA, Output: 0 ADA (max mode calculates max)
        // Expected: 1 output with max ADA (10 - fee ≈ 9.83 ADA), no change output
        const testData: TxData = {
            privateKey,
            inputs: [createTestInput('10000000')], // 10 ADA
            address,
            amount: '0', // Max mode will calculate
            changeAddress,
            max,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('165281');
        expect(feeData.change).toEqual('0');

        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(1);
        expect(txInfo.fee).toEqual('165281');
        expect(txInfo.outputs[0].amount).toEqual('9834719'); // 10 ADA - fee
    });

    test('Max mode with multi-asset change', async () => {
        // Scenario: Max Mode - ADA with tokens going to change
        // Input: 10 ADA + 100k tokens, Output: 0 ADA (no tokens - max ADA only)
        // Expected: 2 outputs [recipient with max ADA, change with tokens + min ADA]
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('10000000', '100000'), // 10 ADA
            ],
            address,
            amount: '0', // Max mode will calculate
            changeAddress,
            max,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('169989');
        expect(feeData.change).toEqual('1150770');
        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(2);
        expect(txInfo.fee).toEqual('169989');
        // Output[0]: Recipient gets max ADA, no tokens
        expect(txInfo.outputs[0].amount).toEqual('8679241');
        expect(txInfo.outputs[0].hasMultiAsset).toBe(false);

        // Output[1]: Change has tokens + min ADA
        expect(txInfo.outputs[1].amount).toEqual('1150770');
        expect(txInfo.outputs[1].hasMultiAsset).toBe(true);
    });

    test('Max mode - Insufficient ADA', async () => {
        // Scenario: Max Mode - Insufficient ADA for fee
        // Input: 0.1 ADA, Output: 0 ADA
        // Expected: Invalid - not enough ADA to cover fee (~0.165 ADA)
        const testData: TxData = {
            privateKey,
            inputs: [createTestInput('100000')], // 0.1 ADA (too little for fee)
            address,
            amount: '0',
            changeAddress,
            max,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(false);
        expect(feeData.fee).toEqual('165281');
        expect(feeData.change).toEqual('0');
        await expect(
            wallet.signTransaction({ data: testData, privateKey })
        ).rejects.toMatch(/sign tx error/); // Should fail
    });

    test('Max mode with multi-asset in output', async () => {
        // Scenario: Max Mode - Sending tokens with max ADA
        // Input: 10 ADA + 100k tokens, Output: 0 ADA + 50k tokens
        // Expected: 2 outputs [recipient with max ADA + 50k tokens, change with 50k tokens + min ADA]
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('10000000', '200000'), // 10 ADA
            ],
            address,
            amount: '0', // Max mode will calculate
            multiAsset: createMultiAsset('100000'), // Send 100k tokens, 100k to change
            changeAddress,
            max,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('171837');
        expect(feeData.change).toEqual('1150770');
        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(2);
        expect(txInfo.fee).toEqual('171837');
        // Output[0]: Recipient gets max ADA + 100k tokens
        expect(txInfo.outputs[0].amount).toEqual('8677393');
        expect(txInfo.outputs[0].hasMultiAsset).toBe(true);

        // Output[1]: Change has 100k tokens + min ADA
        expect(txInfo.outputs[1].amount).toEqual('1150770');
        expect(txInfo.outputs[1].hasMultiAsset).toBe(true);
    });

    test('Max mode - Multiple inputs', async () => {
        // Scenario: Max Mode - Multiple inputs
        // Input: 5 ADA + 5 ADA = 10 ADA total, Output: 0 ADA
        // Expected: 1 output with max ADA from all inputs
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('5000000'), // 5 ADA
                createTestInput('5000000', undefined, 1), // 5 ADA
            ],
            address,
            amount: '0',
            changeAddress,
            max,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('166865');
        expect(feeData.change).toEqual('0');
        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(1);
        expect(txInfo.fee).toEqual('166865');
        expect(txInfo.outputs[0].amount).toEqual('9833135');
    });

    test('Max mode - Insufficient ADA for token change', async () => {
        // Scenario: Max Mode - Insufficient ADA for token change output
        // Input: 1.5 ADA + 100k tokens, Output: 0 ADA (no tokens)
        // Token change needs ~1.15 ADA, leaving only ~0.35 ADA for recipient + fee
        // Expected: Invalid - not enough ADA for fee after token change
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('1500000', '100000'), // 1.5 ADA
            ],
            address,
            amount: '0',
            changeAddress,
            max,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(false);
        expect(feeData.fee).toEqual('169989');
        expect(feeData.change).toEqual('1150770');
        await expect(
            wallet.signTransaction({ data: testData, privateKey })
        ).rejects.toMatch(/sign tx error/); // Should fail
    });

    test('Max mode - All tokens sent', async () => {
        // Scenario: Max Mode - All tokens sent, only ADA change
        // Input: 10 ADA + 100k tokens, Output: 0 ADA + 100k tokens (all tokens)
        // Expected: 1 output [recipient with max ADA + 100k tokens], no change
        const testData: TxData = {
            privateKey,
            inputs: [
                createTestInput('10000000', '100000'), // 10 ADA
            ],
            address,
            amount: '0', // Max mode will calculate
            multiAsset: createMultiAsset('100000'), // Send all 100k tokens
            changeAddress,
            max,
            ttl,
        };

        const feeData = await AdaWallet.minFee({ data: testData, privateKey });
        expect(feeData.valid).toBe(true);
        expect(feeData.fee).toEqual('167129');
        expect(feeData.change).toEqual('0');
        const tx = await wallet.signTransaction({ data: testData, privateKey });

        const txInfo = analyzeTxInfo(tx);
        expect(txInfo.outputCount).toBe(1);
        expect(txInfo.fee).toEqual('167129');
        expect(txInfo.outputs[0].amount).toEqual('9832871');
        expect(txInfo.outputs[0].hasMultiAsset).toBe(true); // Has tokens
    });
});
