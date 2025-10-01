import {
    address,
    appendTransactionMessageInstructions,
    assertIsTransactionWithinSizeLimit,
    compileTransaction,
    createKeyPairSignerFromBytes,
    createSolanaRpc,
    createSolanaRpcSubscriptions,
    createTransactionMessage,
    devnet,
    getSignatureFromTransaction,
    lamports,
    pipe,
    sendAndConfirmTransactionFactory,
    setTransactionMessageFeePayerSigner,
    setTransactionMessageLifetimeUsingBlockhash,
    signTransactionMessageWithSigners,
    type TransactionMessageBytesBase64
} from "@solana/kit";

import { getTransferSolInstruction } from "@solana-program/system";

import wallet from "./dev-wallet.json";

const LAMPORTS_PER_SOL = 1_000_000_000n;

const keypair = await createKeyPairSignerFromBytes(new Uint8Array(wallet));

const turbin3Wallet = address('2KhyrnuNbzNFcbjWBukYuvt7TQwmuNLVFj3GE6aW7jw5');

const rpc = createSolanaRpc(devnet("https://api.devnet.solana.com"));
const rpcSubscriptions = createSolanaRpcSubscriptions(devnet('ws://api.devnet.solana.com'));

const amountLamports = 1n * LAMPORTS_PER_SOL;

const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();

const transferIx = getTransferSolInstruction({
    source: keypair,
    destination: turbin3Wallet,
    amount: lamports(amountLamports)
});

const message = pipe(
    createTransactionMessage({ version: 0 }),
    tx => setTransactionMessageFeePayerSigner(keypair, tx),
    tx => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, tx),
    tx => appendTransactionMessageInstructions([transferIx], tx)
);

const { value: currentBalance } = await rpc.getBalance(keypair.address).send();
const compiled = compileTransaction(message);
const msgBase64 = Buffer.from(compiled.messageBytes).toString('base64') as TransactionMessageBytesBase64;
const { value: estimatedFee } = await rpc.getFeeForMessage(msgBase64).send();

if (estimatedFee == null) {
    throw new Error('Unable to estimate transaction fee');
}

if (currentBalance < (amountLamports + estimatedFee)) {
    throw new Error(`Insufficient balance. Balance: ${currentBalance} lamports, Required: ${amountLamports + estimatedFee} lamports`);
}

const signed = await signTransactionMessageWithSigners(message);
assertIsTransactionWithinSizeLimit(signed);

const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });

try {
    await sendAndConfirm(signed, { commitment: 'confirmed' });
    const signature = getSignatureFromTransaction(signed);
    console.log(`Success! Check out your TX here:\nhttps://explorer.solana.com/tx/${signature}?cluster=devnet`);
} catch (e) {
    console.error('Transfer failed:', e);
}

// Drain remaining balance to Turbin3 wallet
const { value: balanceAfterFirst } = await rpc.getBalance(keypair.address).send();

// Build dummy transfer with 0 to estimate fee
const dummyIx = getTransferSolInstruction({
    source: keypair,
    destination: turbin3Wallet,
    amount: lamports(0n)
});

const { value: latestBlockhash2 } = await rpc.getLatestBlockhash().send();

const dummyMsg = pipe(
    createTransactionMessage({ version: 0 }),
    tx => setTransactionMessageFeePayerSigner(keypair, tx),
    tx => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash2, tx),
    tx => appendTransactionMessageInstructions([dummyIx], tx)
);

const compiledDummy = compileTransaction(dummyMsg);
const msgBase64Dummy = Buffer.from(compiledDummy.messageBytes).toString('base64') as TransactionMessageBytesBase64;
const { value: feeForDrain } = await rpc.getFeeForMessage(msgBase64Dummy).send();

if (feeForDrain == null) {
    throw new Error('Unable to calculate transaction fee');
}
if (balanceAfterFirst < feeForDrain) {
    throw new Error(`Insufficient balance to cover the transaction fee.\nBalance: ${balanceAfterFirst}, Fee: ${feeForDrain}`);
}

const sendAmount = balanceAfterFirst - feeForDrain;

if (sendAmount > 0n) {
    const drainIx = getTransferSolInstruction({
        source: keypair,
        destination: turbin3Wallet,
        amount: lamports(sendAmount)
    });

    const drainMsg = pipe(
        createTransactionMessage({ version: 0 }),
        tx => setTransactionMessageFeePayerSigner(keypair, tx),
        tx => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash2, tx),
        tx => appendTransactionMessageInstructions([drainIx], tx)
    );

    const signedDrain = await signTransactionMessageWithSigners(drainMsg);
    assertIsTransactionWithinSizeLimit(signedDrain);

    try {
        await sendAndConfirm(signedDrain, { commitment: 'confirmed' });
        const signature2 = getSignatureFromTransaction(signedDrain);
        console.log(`Success! Drained remaining balance. TX:\nhttps://explorer.solana.com/tx/${signature2}?cluster=devnet`);
    } catch (e) {
        console.error('Drain transfer failed:', e);
    }
} else {
    console.log('No remaining balance to drain.');
}
