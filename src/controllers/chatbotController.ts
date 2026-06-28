import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { asyncHandler } from "../middlewares/asyncHandler";
import { AppError } from "../middlewares/errorHandler";
import { handleChatMessage, ChatMessage } from "../services/chatbotService";
import { Teacher } from "../models/Teacher";
import { Student } from "../models/Student";
import { Parent } from "../models/Parent";
import { Employee } from "../models/Employee";

import { env } from "../config/env";

const JWT_SECRET = env.JWT_SECRET;

export const sendMessage = asyncHandler(
  async (req: Request, res: Response) => {
    const { message, conversationHistory = [] } = req.body;

    if (!message || typeof message !== "string" || message.trim().length === 0) {
      throw new AppError(400, "Message is required");
    }

    // Extract user from JWT
    const token = req.headers.authorization?.replace("Bearer ", "");
    if (!token) {
      throw new AppError(401, "No token provided");
    }

    let decoded: any;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      console.error("JWT verification error in chatbotController:", err);
      throw new AppError(401, "Invalid or expired token");
    }

    // Get user name for personalization
    let userName = "User";
    try {
      switch (decoded.role) {
        case "teacher": {
          const teacher = await Teacher.findById(decoded.referenceId).lean();
          if (teacher) userName = `${teacher.firstName} ${teacher.lastName}`;
          break;
        }
        case "student": {
          const student = await Student.findById(decoded.referenceId).lean();
          if (student) userName = `${student.firstName} ${student.lastName}`;
          break;
        }
        case "parent": {
          const parent = await Parent.findById(decoded.referenceId).lean();
          if (parent) userName = `${parent.firstName} ${parent.lastName}`;
          break;
        }
        case "admin":
        case "employee": {
          const employee = await Employee.findById(decoded.referenceId).lean();
          if (employee)
            userName = `${employee.firstName} ${employee.lastName}`;
          break;
        }
      }
    } catch {
      // Use default userName if lookup fails
    }

    // Validate conversation history format
    const validHistory: ChatMessage[] = Array.isArray(conversationHistory)
      ? conversationHistory.filter(
          (msg: any) =>
            msg &&
            (msg.role === "user" || msg.role === "model") &&
            Array.isArray(msg.parts) &&
            msg.parts.length > 0,
        )
      : [];

    const { reply, updatedHistory } = await handleChatMessage(
      message.trim(),
      validHistory,
      {
        role: decoded.role,
        referenceId: decoded.referenceId,
        userId: decoded.id,
        userName,
      },
    );

    res.status(200).json({
      success: true,
      data: {
        reply,
        conversationHistory: updatedHistory,
      },
    });
  },
);
