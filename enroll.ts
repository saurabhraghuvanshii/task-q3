// enroll.ts

import {
    address,
    appendTransactionMessageInstructions,
    assertIsTransactionWithinSizeLimit,
    createKeyPairSignerFromBytes,
    createSolanaRpc,
    createSolanaRpcSubscriptions,
    createTransactionMessage,
    devnet,
    getSignatureFromTransaction,
    pipe,
    sendAndConfirmTransactionFactory,
    setTransactionMessageFeePayerSigner,
    setTransactionMessageLifetimeUsingBlockhash,
    signTransactionMessageWithSigners,
    addSignersToTransactionMessage,
    getProgramDerivedAddress,
    generateKeyPairSigner,
    getAddressEncoder
} from "@solana/kit";
import { getInitializeInstruction, getSubmitTsInstruction } from "./clients/js/src/generated/index";

import turbin3Wallet from "./Turbin3-wallet.json";
import bs58 from "bs58";

const MPL_CORE_PROGRAM = address("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d");
const PROGRAM_ADDRESS = address("TRBZyQHB3m68FGeVsqTK39Wm4xejadjVhP5MAZaKWDM");
const SYSTEM_PROGRAM = address("11111111111111111111111111111111");
const COLLECTION = address("5ebsp5RChCGK7ssRZMVMufgVZhd2kFbNaotcZ5UvytN2");

const keypair = await createKeyPairSignerFromBytes(new Uint8Array(bs58.decode(turbin3Wallet.turbin3Wallet)));

const rpc = createSolanaRpc(devnet("https://api.devnet.solana.com"));
const rpcSubscriptions = createSolanaRpcSubscriptions(devnet('ws://api.devnet.solana.com'));

const sendAndConfirmTransaction = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });

const addressEncoder = getAddressEncoder();
const accountSeeds = [Buffer.from("prereqs"), addressEncoder.encode(keypair.address)];
const [account, bump] = await getProgramDerivedAddress({
    programAddress: PROGRAM_ADDRESS,
    seeds: accountSeeds
});

const authoritySeeds = [Buffer.from("authority"), addressEncoder.encode(COLLECTION)];
const [authority, authorityBump] = await getProgramDerivedAddress({
    programAddress: PROGRAM_ADDRESS,
    seeds: authoritySeeds
});

const mintKeyPair = await generateKeyPairSigner();


try {
    const initializeIx = getInitializeInstruction({
        github: "saurabhraghuvanshii",
        user: keypair,
        account,
        systemProgram: SYSTEM_PROGRAM
    });

    const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();

    const transactionMessageInit = pipe(
        createTransactionMessage({ version: 0 }),
        (tx) => setTransactionMessageFeePayerSigner(keypair, tx),
        (tx) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, tx),
        (tx) => appendTransactionMessageInstructions([initializeIx], tx)
    );

    const signedTxInit = await signTransactionMessageWithSigners(transactionMessageInit);
    assertIsTransactionWithinSizeLimit(signedTxInit);

    const signatureInit = await sendAndConfirmTransaction(signedTxInit, { commitment: 'confirmed' });

    console.log("Initialize Success! TX here:", `https://explorer.solana.com/tx/${signatureInit}?cluster=devnet`);

} catch (e) {
    console.error("Initialize failed:", e);
}


try {
    const { value: latestBlockhashSubmit } = await rpc.getLatestBlockhash().send();

    const submitIx = getSubmitTsInstruction({
        user: keypair,
        account,
        mint: mintKeyPair,
        collection: COLLECTION,
        authority: authority,
        mplCoreProgram: MPL_CORE_PROGRAM,
        systemProgram: SYSTEM_PROGRAM
    }, { programAddress: PROGRAM_ADDRESS });

    const transactionMessageSubmit = pipe(
        createTransactionMessage({ version: 0 }),
        (tx) => setTransactionMessageFeePayerSigner(keypair, tx),
        (tx) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhashSubmit, tx),
        (tx) => appendTransactionMessageInstructions([submitIx], tx),
        (tx) => addSignersToTransactionMessage([mintKeyPair], tx)
    );

    const signedTxSubmit = await signTransactionMessageWithSigners(transactionMessageSubmit);
    assertIsTransactionWithinSizeLimit(signedTxSubmit);

    const signatureSubmit = await sendAndConfirmTransaction(signedTxSubmit, { commitment: 'confirmed' });

    console.log("Submit Success! Your NFT is minted! TX here:", `https://explorer.solana.com/tx/${signatureSubmit}?cluster=devnet`);

} catch (e) {
    console.error("Submit failed:", e);
}
