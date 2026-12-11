"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setupSocket = void 0;
const socket_io_1 = require("socket.io");
const socketAuth_1 = require("../socket/middleware/socketAuth");
const message_services_1 = require("../services/message.services");
const allowedOrigins = (process.env.CORS_ORIGIN ||
    process.env.FRONTEND_URL ||
    "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
const corsOrigin = allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins;
const setupSocket = (server) => {
    const io = new socket_io_1.Server(server, {
        cors: { origin: corsOrigin, credentials: true },
    });
    io.use(socketAuth_1.socketAuth);
    io.on("connection", (socket) => {
        console.log(`User Connected: ${socket.user.id}`);
        socket.join(`user:${socket.user.id}`);
        (0, message_services_1.negotiationHandler)(io, socket);
        (0, message_services_1.directChatHandler)(io, socket);
        socket.on("disconnect", () => {
            console.log(`User Disconnected: ${socket.user?.id || "unknown"}`);
        });
    });
    return io;
};
exports.setupSocket = setupSocket;
