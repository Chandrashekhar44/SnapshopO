import { Server } from "socket.io";
import { socketAuth } from "./socketAuth.js";
import { client } from "../redis.js";
let io;
const allowedOrigins = (process.env.CORS_ORIGIN ||
    process.env.FRONTEND_URL ||
    "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
const corsOrigin = allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins;
export const initSocket = (server) => {
    io = new Server(server, {
        cors: {
            origin: corsOrigin,
            credentials: true,
        },
    });
    io.use(socketAuth);
    io.on("connection", async (rawSocket) => {
        const socket = rawSocket;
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
        }
        catch (error) {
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
            }
            catch (error) {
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
