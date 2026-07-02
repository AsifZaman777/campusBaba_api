import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { asyncHandler } from "../middlewares/asyncHandler";
import { AppError } from "../middlewares/errorHandler";
import { handleChatMessage, ChatMessage } from "../services/chatbotService";
import { tryIntercept } from "../services/faqInterceptor";
import { Teacher } from "../models/Teacher";
import { Student } from "../models/Student";
import { Parent } from "../models/Parent";
import { Employee } from "../models/Employee";
import { ClassRoom } from "../models/ClassRoom";

import { env } from "../config/env";

const JWT_SECRET = env.JWT_SECRET;

export const sendMessage = asyncHandler(
  async (req: Request, res: Response) => {
    const { message, conversationHistory = [], studentContext, classContext } = req.body;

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

    const userContext = {
      role: decoded.role,
      referenceId: decoded.referenceId,
      userId: decoded.id,
      userName,
    };

    // ── Build enriched message with admin context ─────────────────────
    let enrichedMessage = message.trim();
    if (userContext.role === "admin" || userContext.role === "employee") {
      const contextParts: string[] = [];
      if (studentContext && typeof studentContext === "string") {
        contextParts.push(`[student: ${studentContext}]`);
      }
      if (classContext && typeof classContext === "string") {
        contextParts.push(`[class: ${classContext}]`);
      }
      if (contextParts.length > 0) {
        enrichedMessage = `${enrichedMessage} ${contextParts.join(" ")}`;
      }
    }

    // ── FAQ Interceptor: try to answer without hitting Gemini ──────────
    const faqResult = await tryIntercept(enrichedMessage, userContext);

    if (faqResult && faqResult.matched) {
      // Served by FAQ interceptor — no Gemini call made
      // Add to conversation history for context continuity
      const updatedHistory: ChatMessage[] = Array.isArray(conversationHistory)
        ? [
            ...conversationHistory,
            { role: "user" as const, parts: [{ text: message.trim() }] },
            { role: "model" as const, parts: [{ text: faqResult.reply }] },
          ]
        : [
            { role: "user" as const, parts: [{ text: message.trim() }] },
            { role: "model" as const, parts: [{ text: faqResult.reply }] },
          ];

      return res.status(200).json({
        success: true,
        data: {
          reply: faqResult.reply,
          conversationHistory: updatedHistory,
          source: "faq",
        },
      });
    }

    // ── Gemini: FAQ didn't match, proceed to AI ───────────────────────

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
      enrichedMessage,
      validHistory,
      userContext,
    );

    res.status(200).json({
      success: true,
      data: {
        reply,
        conversationHistory: updatedHistory,
        source: "gemini",
      },
    });
  },
);

// ── Search Students (admin-only) ─────────────────────────────────────────────
export const searchStudents = asyncHandler(
  async (req: Request, res: Response) => {
    const { q } = req.query;

    const filter: any = { status: "active" };
    if (q && typeof q === "string" && q.trim().length > 0) {
      filter.$or = [
        { firstName: { $regex: q.trim(), $options: "i" } },
        { lastName: { $regex: q.trim(), $options: "i" } },
        { studentId: { $regex: q.trim(), $options: "i" } },
      ];
    }

    const students = await Student.find(filter)
      .populate("classRoomId", "name")
      .select("firstName lastName studentId classRoomId")
      .sort("firstName")
      .limit(10)
      .lean();

    res.status(200).json({
      success: true,
      data: students.map((s: any) => ({
        id: s._id,
        name: `${s.firstName} ${s.lastName}`,
        studentId: s.studentId,
        className: s.classRoomId?.name || null,
        classRoomObjectId: s.classRoomId?._id || null,
      })),
    });
  },
);

// ── Search Classes (admin-only) ──────────────────────────────────────────────
export const searchClasses = asyncHandler(
  async (_req: Request, res: Response) => {
    const classes = await ClassRoom.find({ status: "active" })
      .select("name classRoomId currentEnrollment capacity")
      .sort("name")
      .lean();

    res.status(200).json({
      success: true,
      data: classes.map((c) => ({
        id: c._id,
        name: c.name,
        classRoomId: c.classRoomId,
        enrollment: c.currentEnrollment,
        capacity: c.capacity,
      })),
    });
  },
);
