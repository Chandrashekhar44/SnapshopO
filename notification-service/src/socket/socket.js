// src/socket/socket.ts
import { Server } from "socket.io";
import { socketAuth } from "./socketAuth.js";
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
        socket.join(room);
        console.log(`User ${userId} connected: ${socket.id}`);
        console.log(`User ${userId} joined room ${room}`);
        console.log("Rooms:", Array.from(socket.rooms));
        socket.on("disconnect", () => {
            console.log(`User ${userId} disconnected: ${socket.id}`);
        });
    });
};
export const getIO = () => {
    if (!io) {
        throw new Error("Socket is not initialized");
    }
    return io;
};
