import { Server, Socket } from "socket.io";
import { socketAuth } from "../socket/middleware/socketAuth";
import { negotiationHandler, directChatHandler } from "../services/message.services";



const allowedOrigins = (
  process.env.CORS_ORIGIN ||
  process.env.FRONTEND_URL ||
  "http://localhost:3000"
)
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const corsOrigin =
  allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins;

export const setupSocket = (server: any) => {
  const io = new Server(server, {
    cors: { origin: corsOrigin, credentials: true },
  });

  io.use(socketAuth);

  io.on("connection", (socket: Socket) => {
    console.log(`User Connected: ${socket.user.id}`);

    socket.join(`user:${socket.user.id}`);

    negotiationHandler(io, socket);
    directChatHandler(io, socket);

    socket.on("disconnect", () => {
      console.log(`User Disconnected: ${socket.user?.id || "unknown"}`);
    });
  });

  return io;
};