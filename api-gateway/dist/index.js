"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const http_1 = __importDefault(require("http"));
const app_1 = __importDefault(require("./app"));
const service_config_1 = require("./config/service.config");
const server = http_1.default.createServer(app_1.default);
server.listen(service_config_1.env.PORT, () => {
    console.log(`API Gateway running on port ${service_config_1.env.PORT}`);
});
process.on("SIGINT", () => {
    console.log("Shutting down API Gateway...");
    server.close(() => {
        console.log("Server closed");
        process.exit(0);
    });
});
