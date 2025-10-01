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
