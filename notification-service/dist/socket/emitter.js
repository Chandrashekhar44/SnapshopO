// src/socket/emitter.ts
import { getIO } from "./socket.js";
export const emitNotification = (userId, notification) => {
    const io = getIO();
    io.to(`user_${userId}`).emit("notification", notification);
};
