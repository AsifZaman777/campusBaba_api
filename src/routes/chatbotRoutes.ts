import { Router } from "express";
import * as chatbotController from "../controllers/chatbotController";

const router = Router();

router.post("/message", chatbotController.sendMessage);

export default router;
