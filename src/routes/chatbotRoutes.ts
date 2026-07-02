import { Router } from "express";
import * as chatbotController from "../controllers/chatbotController";

const router = Router();

router.post("/message", chatbotController.sendMessage);
router.get("/search/students", chatbotController.searchStudents);
router.get("/search/classes", chatbotController.searchClasses);

export default router;
