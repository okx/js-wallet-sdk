import {
    buildTx,
    signTx,
    serializeTx,
    TxIn,
    MAINNET,
    TESTNET,
    calcTxHash,
} from '../src/zcash';

describe('Transactions', () => {
    const privateKey = Buffer.from(
        '458e7fb32f0f0f4b7df08b6eb1e269d59366920f5f800f907e7746b600cf516c',
        'hex'
    );
    const mainnetAddr = 't1dAEuNwLXZXu3tDjoWuNMo3KjMFFVQnLM3';
    const testnetAddr = 'tmUzzEDRjvE3QC8RBUFD7DTi5LLL4zAEvKW';

    test('single UTXO', async () => {
        const height = 1000000;
        const singleUTXO: TxIn[] = [
            {
                address: mainnetAddr,
                txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                vOut: 0,
                amount: 5000000,
            },
        ];

        const tx = buildTx(
            mainnetAddr,
            singleUTXO,
            [
                {
                    address: 't1cQ6pChVBVndA7RZFGRzy6qStgY2ZuZzie',
                    amount: 2000000,
                },
            ],
            0x5437f330,
            MAINNET,
            5,
            height
        );

        expect(tx.height).toBe(1000000);
        expect(tx.inputs.length).toBe(1);
        expect(tx.outputs.length).toBe(2);
        expect(tx.fee).toBe(10000);
        expect(tx.inputs[0]).toMatchObject({
            address: mainnetAddr,
            txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
            vOut: 0,
            amount: 5000000,
        });
        expect(tx.outputs[0]).toMatchObject({
            address: 't1cQ6pChVBVndA7RZFGRzy6qStgY2ZuZzie',
            amount: 2000000,
        });
        expect(tx.outputs[1]).toMatchObject({
            address: mainnetAddr,
            amount: 2990000,
        });

        const signed = await signTx(privateKey, tx);
        const signedTx = serializeTx(signed);

        expect(signedTx).toBe(
            '050000800a27a72630f337540000000040420f0001563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1000000006a47304402205cb605edea78fd8cbe3f8b9a0802f063aaeaa13241bcebb015c19d149fb0733d02207397a6e5ac10526ced9d6f04a24e74deaa1dac627e586cd7d4ca70cf8baa8098012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff0280841e00000000001976a914cb36ca6c0c7c49433a1a061d595906ca53305f2488acb09f2d00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac000000'
        );
    });

    test('multiple UTXOs', async () => {
        const height = 1000000;
        const multipleUTXOs: TxIn[] = [
            {
                address: mainnetAddr,
                txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                vOut: 0,
                amount: 3000000,
            },
            {
                address: mainnetAddr,
                txId: 'f1e2d3c4b5a6978012345678901234567890abcdef1234567890abcdef123456',
                vOut: 1,
                amount: 3000000,
            },
        ];

        const tx = buildTx(
            mainnetAddr,
            multipleUTXOs,
            [
                {
                    address: 't1cQ6pChVBVndA7RZFGRzy6qStgY2ZuZzie',
                    amount: 5000000,
                },
            ],
            0x5437f330,
            MAINNET,
            5,
            height
        );

        expect(tx.height).toBe(1000000);
        expect(tx.inputs.length).toBe(2);
        expect(tx.outputs.length).toBe(2);
        expect(tx.fee).toBe(10000);

        const signed = await signTx(privateKey, tx);
        const signedTx = serializeTx(signed);

        expect(signedTx).toBe(
            '050000800a27a72630f337540000000040420f0002563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1000000006a473044022071ef6dbc805ca5f9f2e767352564a10d39e36c879f09f8a47003bcaed243b7e602203b0776d633658e3a014178389ba4ec4171449d15dd79100dd354d95faa92ccc4012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff563412efcdab9078563412efcdab907856341290785634128097a6b5c4d3e2f1010000006a47304402204892cba745490cb6f12cc9be9ac5bb21448e57256fce64662d11f02b314c207e0220167c7a8bbf1501e0f1f375eab534ea54b3033a6e7c0b62e0222f164860d76a4d012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff02404b4c00000000001976a914cb36ca6c0c7c49433a1a061d595906ca53305f2488ac301b0f00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac000000'
        );
    });

    test('different height', async () => {
        const height = 2000000;
        const singleUTXO: TxIn[] = [
            {
                address: mainnetAddr,
                txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                vOut: 0,
                amount: 5000000,
            },
        ];

        const tx = buildTx(
            mainnetAddr,
            singleUTXO,
            [
                {
                    address: 't1cQ6pChVBVndA7RZFGRzy6qStgY2ZuZzie',
                    amount: 2000000,
                },
            ],
            0x5437f330,
            MAINNET,
            5,
            height
        );

        expect(tx.height).toBe(2000000);
        expect(tx.inputs.length).toBe(1);
        expect(tx.outputs.length).toBe(2);
        expect(tx.fee).toBe(10000);

        const signed = await signTx(privateKey, tx);
        const signedTx = serializeTx(signed);

        expect(signedTx).toBe(
            '050000800a27a72630f337540000000080841e0001563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1000000006b483045022100c58e9b88951311a66a06ea854afc419547e7913fabb32c0af64902153944634602206df839fe21b06faa2683471b6dd1626ebeb9e9d34743b772c2a3e23352628f1f012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff0280841e00000000001976a914cb36ca6c0c7c49433a1a061d595906ca53305f2488acb09f2d00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac000000'
        );
    });

    test('testnet', async () => {
        const height = 1000000;
        const testnetUTXOs: TxIn[] = [
            {
                address: testnetAddr,
                txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                vOut: 0,
                amount: 5000000,
            },
        ];

        const tx = buildTx(
            testnetAddr,
            testnetUTXOs,
            [
                {
                    address: 'tmGys6dBuEGjch5LFnhdo5gpSa7jiNRWse6',
                    amount: 2000000,
                },
            ],
            0x5437f330,
            TESTNET,
            5,
            height
        );

        expect(tx.height).toBe(1000000);
        expect(tx.inputs.length).toBe(1);
        expect(tx.outputs.length).toBe(2);
        expect(tx.fee).toBe(10000);

        const signed = await signTx(privateKey, tx);
        const signedTx = serializeTx(signed);

        expect(signedTx).toBe(
            '050000800a27a72630f337540000000040420f0001563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1000000006a4730440220501dc96d8d8752996d123eb601f9504e2f63d37f5103232ceabb8fc8f784556a022044062a4da038f91cebc113d45205d1ad5480fef220a735b25b4c15161e5afd9d012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff0280841e00000000001976a9144fb7f7b9ea3859086b151cde4d3c75152e51547288acb09f2d00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac000000'
        );
    });

    test('P2SH output', async () => {
        const height = 1000000;
        const p2shAddr = 't3Vz22vK5z2LcKEdg16Yv4FFneEL1zg9ojd';

        const tx = buildTx(
            mainnetAddr,
            [
                {
                    address: mainnetAddr,
                    txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                    vOut: 0,
                    amount: 5000000,
                },
            ],
            [{ address: p2shAddr, amount: 2000000 }],
            0x5437f330,
            MAINNET,
            5,
            height
        );

        expect(tx.fee).toBe(10000);
        expect(tx.outputs.length).toBe(2);
        expect(tx.outputs[0]).toMatchObject({
            address: p2shAddr,
            amount: 2000000,
        });
        expect(tx.outputs[1]).toMatchObject({
            address: mainnetAddr,
            amount: 2990000,
        });

        const signed = await signTx(privateKey, tx);
        const signedTx = serializeTx(signed);

        expect(signedTx).toBe(
            '050000800a27a72630f337540000000040420f0001563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1000000006a47304402207adb1821dc1c011d780f586d07d71c4ebd2b9153ad3a03e069314816b970ec1f0220773d7c6ac8b9dadbd36f024a591e228aca0e61994636e048601d37089326c6b7012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff0280841e000000000017a9147d46a730d31f97b1930d3368a967c309bd4d136a87b09f2d00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac000000'
        );
    });

    test('create transaction with insufficient funds', async () => {
        const smallUTXO: TxIn[] = [
            {
                address: mainnetAddr,
                txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                vOut: 0,
                amount: 10000,
            },
        ];

        expect(() =>
            buildTx(
                mainnetAddr,
                smallUTXO,
                [
                    {
                        address: 't1cQ6pChVBVndA7RZFGRzy6qStgY2ZuZzie',
                        amount: 10000,
                    },
                ],
                0x5437f330,
                MAINNET,
                5
            )
        ).toThrow('Not enough funds');
    });

    test('create transaction with invalid fee rate', async () => {
        const singleUTXO: TxIn[] = [
            {
                address: mainnetAddr,
                txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                vOut: 0,
                amount: 5000000,
            },
        ];

        const feeRate = 0;

        expect(() =>
            buildTx(
                mainnetAddr,
                singleUTXO,
                [
                    {
                        address: 't1cQ6pChVBVndA7RZFGRzy6qStgY2ZuZzie',
                        amount: 10000,
                    },
                ],
                0x5437f330,
                MAINNET,
                5,
                0,
                546,
                feeRate
            )
        ).toThrow('Fee rate must be at least 1');
    });

    test('v4 transaction', async () => {
        const inputs: TxIn[] = [
            {
                address: mainnetAddr,
                txId: 'd9d081446e7a2b2493314e12a3aff06002365441d868daaa0c876fae98eb1f4c',
                vOut: 1,
                amount: 1361377,
            },
        ];

        const outputs = [
            {
                address: mainnetAddr,
                amount: 10000,
            },
        ];

        const tx = buildTx(
            mainnetAddr, // changeAddress
            inputs,
            outputs,
            0x5437f330,
            MAINNET,
            4 // VERSION_SAPLING (v4)
        );

        expect(tx.version).toBe(4);
        expect(tx.inputs.length).toBe(1);
        expect(tx.outputs.length).toBe(2);
        expect(tx.fee).toBe(10000);
        // Output 0: to address with amount
        expect(tx.outputs[0]).toMatchObject({
            address: mainnetAddr,
            amount: 10000,
        });
        // Output 1: change = 1361377 - 10000 - 10000(fee) = 1341377
        expect(tx.outputs[1]).toMatchObject({
            address: mainnetAddr,
            amount: 1341377,
        });

        const signed = await signTx(privateKey, tx);
        const signedTx = serializeTx(signed);

        const expected =
            '0400008085202f89014c1feb98ae6f870caada68d84154360260f0afa3124e3193242b7a6e4481d0d9010000006a47304402205877b680a423e8bd5f3cab5074e13b39fb6c81e90230ae40637cf67b0c00bd55022043117fcfbce4681b58158c6a8d42da21ef61ff20eefea77f8b66e0a6e053ff14012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff0210270000000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388acc1771400000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac00000000000000000000000000000000000000';
        expect(signedTx).toBe(expected);
    });

    test('buildTx with NU6 branch id produces different signed tx than NU6.2', async () => {
        const nu62Golden =
            '050000800a27a72630f337540000000040420f0001563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1000000006a47304402205cb605edea78fd8cbe3f8b9a0802f063aaeaa13241bcebb015c19d149fb0733d02207397a6e5ac10526ced9d6f04a24e74deaa1dac627e586cd7d4ca70cf8baa8098012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff0280841e00000000001976a914cb36ca6c0c7c49433a1a061d595906ca53305f2488acb09f2d00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac000000';

        const singleUTXO: TxIn[] = [
            {
                address: mainnetAddr,
                txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                vOut: 0,
                amount: 5000000,
            },
        ];

        const tx = buildTx(
            mainnetAddr,
            singleUTXO,
            [
                {
                    address: 't1cQ6pChVBVndA7RZFGRzy6qStgY2ZuZzie',
                    amount: 2000000,
                },
            ],
            0xc8e71055,
            MAINNET,
            5,
            1000000
        );

        const signed = await signTx(privateKey, tx);
        const signedTx = serializeTx(signed);

        expect(signedTx).not.toBe(nu62Golden);
        expect(signedTx).toBe(
            '050000800a27a7265510e7c80000000040420f0001563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1000000006b483045022100f85dca52ed75ee2a50acadfa0cf822b9a1f5f8d2159b383e730cb46c1491e22302203ff17a4b55ec9c85f555b0f36b5e23ed5e081b60919560e9ce6ec3bcef5a9083012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff0280841e00000000001976a914cb36ca6c0c7c49433a1a061d595906ca53305f2488acb09f2d00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac000000'
        );
    });

    test('buildTx with NU5 branch id produces a distinct signed tx', async () => {
        const singleUTXO: TxIn[] = [
            {
                address: mainnetAddr,
                txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
                vOut: 0,
                amount: 5000000,
            },
        ];

        const tx = buildTx(
            mainnetAddr,
            singleUTXO,
            [
                {
                    address: 't1cQ6pChVBVndA7RZFGRzy6qStgY2ZuZzie',
                    amount: 2000000,
                },
            ],
            0xc2d6d0b4,
            MAINNET,
            5,
            1000000
        );

        const signed = await signTx(privateKey, tx);
        const signedTx = serializeTx(signed);

        expect(signedTx).toBe(
            '050000800a27a726b4d0d6c20000000040420f0001563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1000000006b4830450221008cb8d8a45883a6811045f4b22d66c7ec2d755974393286c93337449c65302f0902201aafd7d8ef772deef5a80e7f8e67a5a3a1efe54630e464ae66a5efe451377cde012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff0280841e00000000001976a914cb36ca6c0c7c49433a1a061d595906ca53305f2488acb09f2d00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac000000'
        );
    });
});

describe('Transaction Hashing', () => {
    test('v4 transaction', async () => {
        const rawTx =
            '0400008085202f890148e60ed0cc6bd78f15f7a227df4ef404123f7b3981ef9dbb62292f277ceea1a9010000006a473044022051156af894c67d3e1a5d7ad0d59d34c495ea8355a23972e3fbda338bbbb1c8ed02200393eea2259a0065008b177ae0055778bc0901d33cc827a03fb469ee34cc617501210390c4b83f8fd186808ae7bc97282c27788687695ad37ea9a1171a762d234b4f80ffffffff0210270000000000001976a914ab79d71fa0bf364e502eadbc6b7ab7a5dbed398688ac9ff51200000000001976a914a92b3917939fecdb74173b03488aa39ee13e900a88ac00000000000000000000000000000000000000';

        const hash = calcTxHash(rawTx);

        expect(hash).toBe(
            'ae2fc899950cda0683f0330edfb5eb21c45e39181904ed71fe50f214ecdfea30'
        );
    });

    test('v5 transaction', async () => {
        const rawTx =
            '050000800a27a726f04dec4d0000000080841e0001563412efcdab9078563412efcdab907856341290785634129078f6e5d4c3b2a1000000006b4830450221009d15508fead74ebb96f6e038d7492721ed2c063d6cbe94524085cbbb3947ac3d02204639c08e2f955a72180338dfc911be265bd276d998d5b430c954d41926ac7111012102aa7ef4b1958837763303a675dea8f63eaf264494072f086acdbc78d0decb0d0fffffffff0280841e00000000001976a914cb36ca6c0c7c49433a1a061d595906ca53305f2488acb09f2d00000000001976a914d38fd878fe4f760d3039a7cbe5aa1638d226519388ac000000';

        const hash = calcTxHash(rawTx);
        expect(hash).toBe(
            '34b3920bae3c0de3525b4207034349a540e87b23ca191fc1ac05218ea90b129b'
        );
    });
});
