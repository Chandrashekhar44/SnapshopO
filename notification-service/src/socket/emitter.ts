// src/socket/emitter.ts

import { getIO } from "./socket.js";

export const emitNotification = (
  userId: number,
  notification: unknown
) => {
  const io = getIO();

  io.to(`user_${userId}`).emit(
    "notification",
    notification
  );
};