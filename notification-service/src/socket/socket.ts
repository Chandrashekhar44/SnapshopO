
import { Server } from "socket.io";
import { socketAuth, AuthenticatedSocket } from "./socketAuth.js";
import { client } from "../redis.js";

let io: Server;

export const initSocket = (server: any) => {
  io = new Server(server, {
    cors: {
      origin: "http://localhost:3000",
      credentials: true,
    },
  });

  io.use(socketAuth);

  io.on("connection", async (rawSocket) => {
    const socket = rawSocket as AuthenticatedSocket;
    const userId = socket.user.id;

    const room = `user_${userId}`;
    const redisKey = `user:${userId}:connections`;

    try {
      await socket.join(room);

      await client.sadd(redisKey, socket.id);

      console.log("USER CONNECTED", {
        userId,
        socketId: socket.id,
        room,
      });

    } catch (error) {
      console.error("Socket connection setup failed:", error);
      socket.disconnect(true);
      return;
    }

    socket.on("disconnect", async () => {
      try {
        await client.srem(redisKey, socket.id);

        const remainingConnections = await client.scard(redisKey);

        if (remainingConnections === 0) {
          await client.del(redisKey);
        }

        console.log("USER DISCONNECTED", {
          userId,
          socketId: socket.id,
          remainingConnections,
        });

      } catch (error) {
        console.error("Socket disconnect cleanup failed:", error);
      }
    });
  });
};

export const getIO = () => {
  if (!io) {
    throw new Error("Socket is not initialized");
  }

  return io;
};