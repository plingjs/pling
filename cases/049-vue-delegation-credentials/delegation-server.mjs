import { listenDelegationServer } from "./lib/delegation-server.mjs";

const port = Number(process.env.DELEGATION_PORT ?? 5207);
const running = await listenDelegationServer({ port });

console.log(`pling: delegation credential backend → ${running.url}`);
console.log("pling: demo user session is created by /delegation/session; tokens are held in memory only.");

const stop = async () => {
  await running.close();
  process.exit(0);
};

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
