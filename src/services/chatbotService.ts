import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";
import { env } from "../config/env";
import { Student } from "../models/Student";
import { Payment } from "../models/Payment";
import { Expense } from "../models/Expense";
import { Attendance } from "../models/Attendance";
import { ExamMark } from "../models/ExamMark";
import { Exam } from "../models/Exam";
import { Notice } from "../models/Notice";
import { Routine } from "../models/Routine";
import { Teacher } from "../models/Teacher";
import { Parent } from "../models/Parent";
import { ClassRoom } from "../models/ClassRoom";
import { Course } from "../models/Course";

const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);

// ── Function declarations for Gemini ────────────────────────────────────────

const chatFunctions = [
  {
    name: "get_monthly_income",
    description:
      "Get the total income/revenue of the coaching center for a specific month and year. Only admins can use this.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        month: {
          type: SchemaType.NUMBER,
          description: "Month number (1-12). Use current month if not specified.",
        },
        year: {
          type: SchemaType.NUMBER,
          description: "Year (e.g. 2026). Use current year if not specified.",
        },
      },
      required: ["month", "year"],
    },
  },
  {
    name: "get_monthly_expense",
    description:
      "Get the total expenses of the coaching center for a specific month and year. Only admins can use this.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        month: {
          type: SchemaType.NUMBER,
          description: "Month number (1-12)",
        },
        year: {
          type: SchemaType.NUMBER,
          description: "Year (e.g. 2026)",
        },
      },
      required: ["month", "year"],
    },
  },
  {
    name: "get_dashboard_stats",
    description:
      "Get overall dashboard statistics: total students, teachers, active counts, today's classes. Admins and teachers can use this.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {},
    },
  },
  {
    name: "get_student_report",
    description:
      "Get a student's academic report including exam marks, attendance summary, and payment status. Parents get their child's report, students get their own, admins/teachers can query any student.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        student_name: {
          type: SchemaType.STRING,
          description:
            "Optional student name to search for. If not provided, uses the current user's linked student.",
        },
        month: {
          type: SchemaType.NUMBER,
          description: "Month number (1-12) for the report period",
        },
        year: {
          type: SchemaType.NUMBER,
          description: "Year for the report period",
        },
      },
      required: ["month", "year"],
    },
  },
  {
    name: "get_attendance_summary",
    description:
      "Get attendance summary for a student or a classroom. Shows present/absent/late counts and percentage.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        month: {
          type: SchemaType.NUMBER,
          description: "Month number (1-12)",
        },
        year: {
          type: SchemaType.NUMBER,
          description: "Year",
        },
      },
      required: ["month", "year"],
    },
  },
  {
    name: "get_upcoming_exams",
    description:
      "Get list of upcoming or scheduled exams. Can be filtered by classroom.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        days_ahead: {
          type: SchemaType.NUMBER,
          description: "Number of days ahead to look for exams. Default is 30.",
        },
      },
    },
  },
  {
    name: "get_student_payments",
    description:
      "Get payment history and dues for a student. Parents see their child's payments, students see their own.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        status: {
          type: SchemaType.STRING,
          description:
            "Filter by payment status: pending, paid, overdue, cancelled. Leave empty for all.",
        },
      },
    },
  },
  {
    name: "get_class_routine",
    description:
      "Get the class routine/schedule for a specific day. Teachers see their teaching schedule, students see their class schedule.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        day: {
          type: SchemaType.STRING,
          description:
            "Day of week: monday, tuesday, wednesday, thursday, friday, saturday, sunday. Use today if not specified.",
        },
      },
    },
  },
  {
    name: "get_notices",
    description:
      "Get recent notices/announcements. Filters by target audience based on user role.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        limit: {
          type: SchemaType.NUMBER,
          description: "Number of notices to return. Default is 5.",
        },
        category: {
          type: SchemaType.STRING,
          description:
            "Filter by category: general, academic, exam, event, holiday, urgent",
        },
      },
    },
  },
  {
    name: "get_profit_loss",
    description:
      "Get profit/loss report for a specific period. Only admins can use this.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        month: {
          type: SchemaType.NUMBER,
          description: "Month number (1-12). Leave empty for all time.",
        },
        year: {
          type: SchemaType.NUMBER,
          description: "Year",
        },
      },
    },
  },
];

// ── Function Execution (real MongoDB queries) ───────────────────────────────

export interface UserContext {
  role: string;
  referenceId: string;
  userId: string;
}

export async function executeFunction(
  name: string,
  args: any,
  userContext: UserContext,
): Promise<any> {
  const now = new Date();

  switch (name) {
    case "get_monthly_income": {
      if (userContext.role !== "admin" && userContext.role !== "employee") {
        return { error: "Only admins can view income data." };
      }
      const { month, year } = args;
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59);

      const result = await Payment.aggregate([
        {
          $match: {
            paymentStatus: "paid",
            paidDate: { $gte: startDate, $lte: endDate },
          },
        },
        {
          $group: {
            _id: "$paymentType",
            total: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]);

      const totalIncome = result.reduce((sum, item) => sum + item.total, 0);
      return {
        month,
        year,
        totalIncome,
        breakdown: result.map((r) => ({
          type: r._id,
          amount: r.total,
          count: r.count,
        })),
        currency: "BDT (৳)",
      };
    }

    case "get_monthly_expense": {
      if (userContext.role !== "admin" && userContext.role !== "employee") {
        return { error: "Only admins can view expense data." };
      }
      const { month, year } = args;
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59);

      const result = await Expense.aggregate([
        {
          $match: {
            status: "paid",
            date: { $gte: startDate, $lte: endDate },
          },
        },
        {
          $group: {
            _id: "$category",
            total: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]);

      const totalExpense = result.reduce((sum, item) => sum + item.total, 0);
      return {
        month,
        year,
        totalExpense,
        breakdown: result.map((r) => ({
          category: r._id,
          amount: r.total,
          count: r.count,
        })),
        currency: "BDT (৳)",
      };
    }

    case "get_dashboard_stats": {
      if (
        userContext.role !== "admin" &&
        userContext.role !== "employee" &&
        userContext.role !== "teacher"
      ) {
        return { error: "Only admins and teachers can view dashboard stats." };
      }

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const dayOfWeek = today
        .toLocaleDateString("en-US", { weekday: "long" })
        .toLowerCase();

      const [
        totalStudents,
        activeStudents,
        totalTeachers,
        activeTeachers,
        todaysClasses,
      ] = await Promise.all([
        Student.countDocuments(),
        Student.countDocuments({ status: "active" }),
        Teacher.countDocuments(),
        Teacher.countDocuments({ status: "active" }),
        Routine.countDocuments({ status: "active", dayOfWeek }),
      ]);

      return {
        totalStudents,
        activeStudents,
        totalTeachers,
        activeTeachers,
        todaysClasses,
      };
    }

    case "get_student_report": {
      const { month, year, student_name } = args;
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59);

      // Determine which student(s) to query
      let studentFilter: any = {};

      if (userContext.role === "parent") {
        // Find children linked to this parent
        const children = await Student.find({
          parentId: userContext.referenceId,
        }).lean();
        if (children.length === 0)
          return { error: "No students linked to your account." };

        if (student_name) {
          const matched = children.filter(
            (c) =>
              `${c.firstName} ${c.lastName}`
                .toLowerCase()
                .includes(student_name.toLowerCase()),
          );
          if (matched.length === 0)
            return { error: `No child named "${student_name}" found.` };
          studentFilter = {
            _id: { $in: matched.map((c) => c._id) },
          };
        } else {
          studentFilter = {
            _id: { $in: children.map((c) => c._id) },
          };
        }
      } else if (userContext.role === "student") {
        studentFilter = { _id: userContext.referenceId };
      } else if (
        userContext.role === "admin" ||
        userContext.role === "employee"
      ) {
        if (student_name) {
          studentFilter = {
            $or: [
              { firstName: { $regex: student_name, $options: "i" } },
              { lastName: { $regex: student_name, $options: "i" } },
            ],
          };
        } else {
          return {
            error: "Please specify a student name to get their report.",
          };
        }
      } else if (userContext.role === "teacher") {
        if (student_name) {
          studentFilter = {
            $or: [
              { firstName: { $regex: student_name, $options: "i" } },
              { lastName: { $regex: student_name, $options: "i" } },
            ],
          };
        } else {
          return {
            error: "Please specify a student name to get their report.",
          };
        }
      }

      const students = await Student.find(studentFilter)
        .limit(5)
        .lean();

      if (students.length === 0) return { error: "No students found." };

      const reports = [];
      for (const student of students) {
        // Get exam marks
        const examMarks = await ExamMark.find({
          studentId: student.studentId,
        }).lean();

        // Get exams in date range
        const examsInRange = await Exam.find({
          date: { $gte: startDate, $lte: endDate },
        }).lean();
        const examIdsInRange = examsInRange.map((e) => e.examId);

        const marksInRange = examMarks.filter((m) =>
          examIdsInRange.includes(m.examId),
        );

        // Get attendance
        const attendance = await Attendance.aggregate([
          {
            $match: {
              studentId: student._id,
              date: { $gte: startDate, $lte: endDate },
            },
          },
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
            },
          },
        ]);

        const attendanceSummary: any = {};
        let totalDays = 0;
        attendance.forEach((a) => {
          attendanceSummary[a._id] = a.count;
          totalDays += a.count;
        });

        // Get payments
        const payments = await Payment.find({
          studentId: student._id,
          $or: [
            { paidDate: { $gte: startDate, $lte: endDate } },
            {
              dueDate: { $gte: startDate, $lte: endDate },
              paymentStatus: { $ne: "paid" },
            },
          ],
        }).lean();

        reports.push({
          studentName: `${student.firstName} ${student.lastName}`,
          studentId: student.studentId,
          examResults: marksInRange.map((m) => ({
            examId: m.examId,
            marks: m.marksObtained,
            grade: m.grade || "N/A",
            status: m.status,
          })),
          attendance: {
            totalDays,
            ...attendanceSummary,
            attendanceRate:
              totalDays > 0
                ? (
                    ((attendanceSummary.present || 0) / totalDays) *
                    100
                  ).toFixed(1) + "%"
                : "N/A",
          },
          payments: payments.map((p) => ({
            type: p.paymentType,
            amount: p.amount,
            status: p.paymentStatus,
            dueDate: p.dueDate,
          })),
        });
      }

      return { month, year, reports };
    }

    case "get_attendance_summary": {
      const { month, year, student_name } = args;
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59);

      let matchFilter: any = {
        date: { $gte: startDate, $lte: endDate },
      };

      if (userContext.role === "student") {
        matchFilter.studentId = userContext.referenceId;
      } else if (userContext.role === "parent") {
        const children = await Student.find({
          parentId: userContext.referenceId,
        }).lean();
        matchFilter.studentId = { $in: children.map((c) => c._id) };
      } else if (
        (userContext.role === "admin" || userContext.role === "employee") &&
        student_name
      ) {
        // Admin querying a specific student by name
        const students = await Student.find({
          $or: [
            { firstName: { $regex: student_name, $options: "i" } },
            { lastName: { $regex: student_name, $options: "i" } },
          ],
        })
          .limit(5)
          .lean();
        if (students.length === 0)
          return { error: `"${student_name}" নামে কোন শিক্ষার্থী পাওয়া যায়নি।` };
        matchFilter.studentId = { $in: students.map((s) => s._id) };
      }

      const summary = await Attendance.aggregate([
        { $match: matchFilter },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
      ]);

      const result: any = { month, year, studentName: student_name || null };
      let total = 0;
      summary.forEach((s) => {
        result[s._id] = s.count;
        total += s.count;
      });
      result.totalRecords = total;
      result.attendanceRate =
        total > 0
          ? (((result.present || 0) / total) * 100).toFixed(1) + "%"
          : "N/A";

      return result;
    }

    case "get_upcoming_exams": {
      const daysAhead = args.days_ahead || 30;
      const endDate = new Date();
      endDate.setDate(endDate.getDate() + daysAhead);

      let filter: any = {
        date: { $gte: now, $lte: endDate },
        status: "scheduled",
      };

      if (userContext.role === "student") {
        const student = await Student.findById(
          userContext.referenceId,
        ).lean();
        if (student?.classRoomId) {
          filter.classRoomId = student.classRoomId;
        }
      }

      const exams = await Exam.find(filter)
        .populate("courseId", "name code")
        .populate("classRoomId", "name")
        .sort("date")
        .limit(10)
        .lean();

      return {
        count: exams.length,
        exams: exams.map((e: any) => ({
          name: e.name,
          type: e.examType,
          date: e.date,
          startTime: e.startTime,
          endTime: e.endTime,
          course: e.courseId?.name || "N/A",
          classroom: e.classRoomId?.name || "N/A",
          totalMarks: e.totalMarks,
        })),
      };
    }

    case "get_student_payments": {
      const { student_name } = args;
      let studentFilter: any = {};

      if (userContext.role === "student") {
        studentFilter = { studentId: userContext.referenceId };
      } else if (userContext.role === "parent") {
        const children = await Student.find({
          parentId: userContext.referenceId,
        }).lean();
        studentFilter = { studentId: { $in: children.map((c) => c._id) } };
      } else if (
        userContext.role === "admin" ||
        userContext.role === "employee"
      ) {
        if (student_name) {
          // Look up student by name
          const students = await Student.find({
            $or: [
              { firstName: { $regex: student_name, $options: "i" } },
              { lastName: { $regex: student_name, $options: "i" } },
            ],
          })
            .limit(5)
            .lean();
          if (students.length === 0)
            return { error: `"${student_name}" নামে কোন শিক্ষার্থী পাওয়া যায়নি।` };
          studentFilter = { studentId: { $in: students.map((s) => s._id) } };
        }
        // If no student_name, admin sees all payments (no filter)
      } else {
        return { error: "You don't have permission to view payment data." };
      }

      const filter: any = { ...studentFilter };
      if (args.status) filter.paymentStatus = args.status;

      const payments = await Payment.find(filter)
        .populate("studentId", "firstName lastName studentId")
        .sort("-dueDate")
        .limit(20)
        .lean();

      const totalDue = payments
        .filter((p) => p.paymentStatus !== "paid")
        .reduce((sum, p) => sum + p.amount, 0);
      const totalPaid = payments
        .filter((p) => p.paymentStatus === "paid")
        .reduce((sum, p) => sum + p.amount, 0);

      return {
        totalDue,
        totalPaid,
        currency: "BDT (৳)",
        payments: payments.map((p: any) => ({
          student: p.studentId
            ? `${p.studentId.firstName} ${p.studentId.lastName}`
            : "N/A",
          type: p.paymentType,
          amount: p.amount,
          status: p.paymentStatus,
          dueDate: p.dueDate,
          paidDate: p.paidDate,
        })),
      };
    }

    case "get_class_routine": {
      const day =
        args.day ||
        now
          .toLocaleDateString("en-US", { weekday: "long" })
          .toLowerCase();

      let filter: any = { dayOfWeek: day, status: "active" };

      if (userContext.role === "teacher") {
        const teacher = await Teacher.findById(
          userContext.referenceId,
        ).lean();
        if (teacher) filter.teacherId = teacher.teacherId;
      } else if (userContext.role === "student") {
        const student = await Student.findById(
          userContext.referenceId,
        ).lean();
        if (student?.classRoomId) {
          const classroom = await ClassRoom.findById(
            student.classRoomId,
          ).lean();
          if (classroom) filter.classRoomId = classroom.classRoomId;
        }
      }

      const routines = await Routine.find(filter)
        .sort("startTime")
        .lean();

      return {
        day,
        classCount: routines.length,
        schedule: routines.map((r) => ({
          subject: r.subject,
          startTime: r.startTime,
          endTime: r.endTime,
          room: r.roomNumber,
        })),
      };
    }

    case "get_notices": {
      const limit = args.limit || 5;
      const filter: any = { status: "published" };

      if (args.category) filter.category = args.category;

      // Role-based audience filtering
      const roleMap: Record<string, string> = {
        student: "student",
        parent: "parent",
        teacher: "teacher",
        employee: "employee",
        admin: "all",
      };
      const audience = roleMap[userContext.role] || "all";
      if (audience !== "all") {
        filter.targetAudience = { $in: [audience, "all"] };
      }

      const notices = await Notice.find(filter)
        .sort("-publishDate")
        .limit(limit)
        .lean();

      return {
        count: notices.length,
        notices: notices.map((n) => ({
          title: n.title,
          content:
            n.content.length > 200
              ? n.content.substring(0, 200) + "..."
              : n.content,
          category: n.category,
          priority: n.priority,
          publishDate: n.publishDate,
        })),
      };
    }

    case "get_profit_loss": {
      if (userContext.role !== "admin" && userContext.role !== "employee") {
        return { error: "Only admins can view profit/loss data." };
      }

      const paymentFilter: any = { paymentStatus: "paid" };
      const expenseFilter: any = { status: "paid" };

      if (args.month && args.year) {
        const startDate = new Date(args.year, args.month - 1, 1);
        const endDate = new Date(args.year, args.month, 0, 23, 59, 59);
        paymentFilter.paidDate = { $gte: startDate, $lte: endDate };
        expenseFilter.date = { $gte: startDate, $lte: endDate };
      }

      const [incomeResult, expenseResult] = await Promise.all([
        Payment.aggregate([
          { $match: paymentFilter },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
        Expense.aggregate([
          { $match: expenseFilter },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
      ]);

      const income = incomeResult[0]?.total || 0;
      const expense = expenseResult[0]?.total || 0;
      const profit = income - expense;

      return {
        period: args.month
          ? `${args.year}-${String(args.month).padStart(2, "0")}`
          : "All Time",
        totalIncome: income,
        totalExpense: expense,
        netProfit: profit,
        profitMargin:
          income > 0 ? ((profit / income) * 100).toFixed(1) + "%" : "0%",
        currency: "BDT (৳)",
      };
    }

    default:
      return { error: `Unknown function: ${name}` };
  }
}

// ── System Prompt ───────────────────────────────────────────────────────────

function buildSystemPrompt(role: string, userName: string): string {
  return `You are "CampusBaba AI", a smart assistant for a coaching center management system called CampusBaba.

CRITICAL LANGUAGE RULES:
- You MUST detect the language of the user's message.
- If the user writes in Bangla (বাংলা), respond ENTIRELY in Bangla.
- If the user writes in English, respond in English.
- If the user mixes both, respond in the dominant language.
- Use BDT (৳) for currency values when responding in Bangla, and BDT for English.

USER CONTEXT:
- Name: ${userName}
- Role: ${role}
- Current Date: ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
- Current Month Number: ${new Date().getMonth() + 1}
- Current Year: ${new Date().getFullYear()}

ROLE-SPECIFIC BEHAVIOR:
${role === "admin" || role === "employee" ? `- This user is an ADMIN. They can access ALL data including income, expenses, profit/loss, student reports, attendance, etc.
- When they ask about "income" or "আয়" or revenue, use get_monthly_income.
- When they ask about expenses or "খরচ", use get_monthly_expense.
- When they ask about profit/loss, use get_profit_loss.` : ""}
${role === "parent" ? `- This user is a PARENT/GUARDIAN. They can only see data about their own children.
- When they ask about "my child" or "আমার ছেলে/মেয়ে", get their child's report.
- They CANNOT see income, expense, or profit data — politely decline and explain.` : ""}
${role === "student" ? `- This user is a STUDENT. They can only see their own data.
- When they ask about "my" data, it refers to their own records.
- They CANNOT see income, expense, or profit data — politely decline.` : ""}
${role === "teacher" ? `- This user is a TEACHER. They can see their own schedule and class-related data.
- They can view dashboard stats and student reports for students in their classes.
- They CANNOT see income, expense, or profit data — politely decline.` : ""}

RESPONSE STYLE:
- Be friendly and helpful.
- Keep responses concise but informative.
- Format numbers nicely (use commas for thousands).
- When showing financial data, always include the currency.
- If data is empty or zero, explain it naturally.
- Don't show raw IDs to the user — use names.
- When the user asks about "this month" or "এই মাসে", use the current month and year.
- If the user's query cannot be answered with available functions, say so politely.`;
}

// ── Main Chat Handler ───────────────────────────────────────────────────────

export interface ChatMessage {
  role: "user" | "model";
  parts: { text: string }[];
}

export async function handleChatMessage(
  message: string,
  conversationHistory: ChatMessage[],
  userContext: UserContext & { userName: string },
): Promise<{ reply: string; updatedHistory: ChatMessage[] }> {
  const model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    tools: [{ functionDeclarations: chatFunctions as any }],
    systemInstruction: buildSystemPrompt(
      userContext.role,
      userContext.userName,
    ),
  });

  // Build the chat with history
  const chat = model.startChat({
    history: conversationHistory,
  });

  // Send user message
  let result = await chat.sendMessage(message);
  let response = result.response;

  // Handle function calls (may be multiple rounds)
  let maxIterations = 5;
  while (response.candidates?.[0]?.content?.parts) {
    const functionCallPart = response.candidates[0].content.parts.find(
      (part: any) => part.functionCall,
    );

    if (!functionCallPart || !functionCallPart.functionCall) break;
    if (maxIterations-- <= 0) break;

    const { name, args } = functionCallPart.functionCall;

    // Execute the function against MongoDB
    const functionResult = await executeFunction(
      name,
      args || {},
      userContext,
    );

    // Send function result back to Gemini
    result = await chat.sendMessage([
      {
        functionResponse: {
          name,
          response: { result: functionResult },
        },
      },
    ]);
    response = result.response;
  }

  const replyText =
    response.text() || "দুঃখিত, আমি আপনার প্রশ্নের উত্তর দিতে পারছি না।";

  // Build updated history
  const updatedHistory: ChatMessage[] = [
    ...conversationHistory,
    { role: "user", parts: [{ text: message }] },
    { role: "model", parts: [{ text: replyText }] },
  ];

  return { reply: replyText, updatedHistory };
}
