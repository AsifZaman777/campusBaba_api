import { executeFunction, UserContext } from "./chatbotService";

// ── FAQ Keyword Definitions ─────────────────────────────────────────────────

interface FAQEntry {
  keywords: string[];
  functionName: string;
  argsBuilder: (message: string) => any;
  allowedRoles: string[];
  formatResponse: (data: any) => string;
}

/** Extract [student: <name>] or [class: <name>] tags from enriched message */
function extractStudentName(message: string): string | undefined {
  const match = message.match(/\[student:\s*([^\]]+)\]/i);
  return match ? match[1].trim() : undefined;
}

function extractClassName(message: string): string | undefined {
  const match = message.match(/\[class:\s*([^\]]+)\]/i);
  return match ? match[1].trim() : undefined;
}

function getCurrentMonth(): number {
  return new Date().getMonth() + 1;
}

function getCurrentYear(): number {
  return new Date().getFullYear();
}

const FAQ_ENTRIES: FAQEntry[] = [
  // ── Total Students ──────────────────────────────────────────────────
  {
    keywords: [
      "total-students",
      "total students",
      "মোট ছাত্র",
      "মোট শিক্ষার্থী",
      "কতজন ছাত্র",
      "student count",
      "how many students",
    ],
    functionName: "get_dashboard_stats",
    argsBuilder: () => ({}),
    allowedRoles: ["admin", "employee", "teacher"],
    formatResponse: (data) => {
      if (data.error) return `⚠️ ${data.error}`;
      return `📊 **Dashboard Stats**\n\n- মোট শিক্ষার্থী: **${data.totalStudents}** জন\n- সক্রিয় শিক্ষার্থী: **${data.activeStudents}** জন\n- মোট শিক্ষক: **${data.totalTeachers}** জন\n- সক্রিয় শিক্ষক: **${data.activeTeachers}** জন\n- আজকের ক্লাস: **${data.todaysClasses}** টি`;
    },
  },

  // ── Total Salary / Expense ──────────────────────────────────────────
  {
    keywords: [
      "total-salary",
      "total salary",
      "মোট বেতন",
      "salary",
      "বেতন",
      "monthly expense",
      "মোট খরচ",
      "এই মাসের খরচ",
    ],
    functionName: "get_monthly_expense",
    argsBuilder: () => ({ month: getCurrentMonth(), year: getCurrentYear() }),
    allowedRoles: ["admin", "employee"],
    formatResponse: (data) => {
      if (data.error) return `⚠️ ${data.error}`;
      const breakdown = data.breakdown
        .map(
          (b: any) =>
            `- ${b.category || "Other"}: ৳${b.amount.toLocaleString()} (${b.count} টি)`
        )
        .join("\n");
      return `💸 **${data.year} সালের ${data.month} নং মাসের খরচ**\n\n**মোট খরচ: ৳${data.totalExpense.toLocaleString()}**\n\n${breakdown || "কোন খরচ পাওয়া যায়নি।"}`;
    },
  },

  // ── Monthly Income ──────────────────────────────────────────────────
  {
    keywords: [
      "monthly income",
      "monthly-income",
      "মোট আয়",
      "এই মাসের আয়",
      "total income",
      "total revenue",
      "আয়",
      "income",
    ],
    functionName: "get_monthly_income",
    argsBuilder: () => ({ month: getCurrentMonth(), year: getCurrentYear() }),
    allowedRoles: ["admin", "employee"],
    formatResponse: (data) => {
      if (data.error) return `⚠️ ${data.error}`;
      const breakdown = data.breakdown
        .map(
          (b: any) =>
            `- ${b.type || "Other"}: ৳${b.amount.toLocaleString()} (${b.count} টি)`
        )
        .join("\n");
      return `💰 **${data.year} সালের ${data.month} নং মাসের আয়**\n\n**মোট আয়: ৳${data.totalIncome.toLocaleString()}**\n\n${breakdown || "কোন আয় পাওয়া যায়নি।"}`;
    },
  },

  // ── Notices ──────────────────────────────────────────────────────────
  {
    keywords: [
      "notice",
      "notices",
      "নোটিশ",
      "নতুন নোটিশ",
      "recent notices",
      "show notices",
      "announcement",
    ],
    functionName: "get_notices",
    argsBuilder: () => ({ limit: 5 }),
    allowedRoles: ["admin", "employee", "teacher", "student", "parent"],
    formatResponse: (data) => {
      if (data.error) return `⚠️ ${data.error}`;
      if (data.count === 0) return "📢 বর্তমানে কোন নোটিশ নেই।";
      const notices = data.notices
        .map(
          (n: any, i: number) =>
            `${i + 1}. **${n.title}**\n   ${n.content}\n   📅 ${new Date(n.publishDate).toLocaleDateString("bn-BD")} | 🏷️ ${n.category} | ${n.priority === "urgent" ? "🔴 জরুরি" : n.priority === "high" ? "🟠 গুরুত্বপূর্ণ" : "🟢 সাধারণ"}`
        )
        .join("\n\n");
      return `📢 **সাম্প্রতিক নোটিশ (${data.count} টি)**\n\n${notices}`;
    },
  },

  // ── Upcoming Exams ──────────────────────────────────────────────────
  {
    keywords: [
      "upcoming exams",
      "upcoming-exams",
      "পরীক্ষা",
      "আগামী পরীক্ষা",
      "exam schedule",
      "next exam",
      "পরীক্ষার সময়সূচি",
    ],
    functionName: "get_upcoming_exams",
    argsBuilder: () => ({ days_ahead: 30 }),
    allowedRoles: ["admin", "employee", "teacher", "student", "parent"],
    formatResponse: (data) => {
      if (data.error) return `⚠️ ${data.error}`;
      if (data.count === 0)
        return "📝 আগামী ৩০ দিনে কোন নির্ধারিত পরীক্ষা নেই।";
      const exams = data.exams
        .map(
          (e: any, i: number) =>
            `${i + 1}. **${e.name}** (${e.type})\n   📚 ${e.course} | 🏫 ${e.classroom}\n   📅 ${new Date(e.date).toLocaleDateString("bn-BD")} | ⏰ ${e.startTime} - ${e.endTime}\n   মোট নম্বর: ${e.totalMarks}`
        )
        .join("\n\n");
      return `📝 **আগামী পরীক্ষাসমূহ (${data.count} টি)**\n\n${exams}`;
    },
  },

  // ── Student Report ──────────────────────────────────────────────────
  {
    keywords: [
      "student report",
      "student-report",
      "রিপোর্ট",
      "ছাত্রের রিপোর্ট",
      "academic report",
      "রিজাল্ট",
      "result",
    ],
    functionName: "get_student_report",
    argsBuilder: (msg: string) => ({
      month: getCurrentMonth(),
      year: getCurrentYear(),
      ...(extractStudentName(msg) ? { student_name: extractStudentName(msg) } : {}),
    }),
    allowedRoles: ["admin", "employee", "teacher", "student", "parent"],
    formatResponse: (data) => {
      if (data.error) return `⚠️ ${data.error}`;
      if (!data.reports || data.reports.length === 0)
        return "📋 কোন রিপোর্ট পাওয়া যায়নি।";
      const reports = data.reports
        .map((r: any) => {
          const exams =
            r.examResults.length > 0
              ? r.examResults
                  .map(
                    (e: any) =>
                      `  - পরীক্ষা: ${e.examId} | নম্বর: ${e.marks} | গ্রেড: ${e.grade} | ${e.status}`
                  )
                  .join("\n")
              : "  কোন পরীক্ষার ফলাফল নেই";
          return `👤 **${r.studentName}** (${r.studentId})\n\n**পরীক্ষার ফলাফল:**\n${exams}\n\n**উপস্থিতি:** ${r.attendance.attendanceRate} (${r.attendance.totalDays} দিন)\n\n**পেমেন্ট:** ${r.payments.length} টি রেকর্ড`;
        })
        .join("\n\n---\n\n");
      return `📋 **ছাত্র রিপোর্ট — ${data.year} সালের ${data.month} নং মাস**\n\n${reports}`;
    },
  },

  // ── Attendance ──────────────────────────────────────────────────────
  {
    keywords: [
      "attendance",
      "উপস্থিতি",
      "হাজিরা",
      "attendance summary",
      "attendance report",
    ],
    functionName: "get_attendance_summary",
    argsBuilder: (msg: string) => ({
      month: getCurrentMonth(),
      year: getCurrentYear(),
      ...(extractStudentName(msg) ? { student_name: extractStudentName(msg) } : {}),
    }),
    allowedRoles: ["admin", "employee", "teacher", "student", "parent"],
    formatResponse: (data) => {
      if (data.error) return `⚠️ ${data.error}`;
      const header = data.studentName
        ? `✅ **${data.studentName}-এর উপস্থিতি — ${data.year} সালের ${data.month} নং মাস**`
        : `✅ **উপস্থিতি সারসংক্ষেপ — ${data.year} সালের ${data.month} নং মাস**`;
      return `${header}\n\n- মোট দিন: **${data.totalRecords}** দিন\n- উপস্থিত: **${data.present || 0}** দিন\n- অনুপস্থিত: **${data.absent || 0}** দিন\n- দেরিতে: **${data.late || 0}** দিন\n- উপস্থিতির হার: **${data.attendanceRate}**`;
    },
  },

  // ── Class Routine ───────────────────────────────────────────────────
  {
    keywords: [
      "routine",
      "রুটিন",
      "class routine",
      "class schedule",
      "আজকের ক্লাস",
      "today's class",
      "schedule",
    ],
    functionName: "get_class_routine",
    argsBuilder: () => ({}),
    allowedRoles: ["admin", "employee", "teacher", "student", "parent"],
    formatResponse: (data) => {
      if (data.error) return `⚠️ ${data.error}`;
      if (data.classCount === 0) return `📅 ${data.day} তে কোন ক্লাস নেই।`;
      const schedule = data.schedule
        .map(
          (s: any, i: number) =>
            `${i + 1}. **${s.subject}**\n   ⏰ ${s.startTime} - ${s.endTime} | 🏫 রুম: ${s.room || "N/A"}`
        )
        .join("\n\n");
      return `📅 **${data.day} — ক্লাস রুটিন (${data.classCount} টি ক্লাস)**\n\n${schedule}`;
    },
  },

  // ── Profit/Loss ─────────────────────────────────────────────────────
  {
    keywords: [
      "profit",
      "loss",
      "profit-loss",
      "profit/loss",
      "লাভ",
      "ক্ষতি",
      "লাভ-ক্ষতি",
    ],
    functionName: "get_profit_loss",
    argsBuilder: () => ({ month: getCurrentMonth(), year: getCurrentYear() }),
    allowedRoles: ["admin", "employee"],
    formatResponse: (data) => {
      if (data.error) return `⚠️ ${data.error}`;
      const profitIcon = data.netProfit >= 0 ? "📈" : "📉";
      return `${profitIcon} **লাভ-ক্ষতি রিপোর্ট — ${data.period}**\n\n- মোট আয়: ৳${data.totalIncome.toLocaleString()}\n- মোট খরচ: ৳${data.totalExpense.toLocaleString()}\n- **নিট লাভ: ৳${data.netProfit.toLocaleString()}**\n- লাভের হার: ${data.profitMargin}`;
    },
  },

  // ── Fees / Payments ─────────────────────────────────────────────────
  {
    keywords: [
      "fees",
      "payment",
      "payments",
      "বাকি",
      "ফি",
      "পেমেন্ট",
      "due fees",
      "বাকি fees",
    ],
    functionName: "get_student_payments",
    argsBuilder: (msg: string) => ({
      ...(extractStudentName(msg) ? { student_name: extractStudentName(msg) } : {}),
    }),
    allowedRoles: ["admin", "employee", "student", "parent"],
    formatResponse: (data) => {
      if (data.error) return `⚠️ ${data.error}`;
      const payments =
        data.payments.length > 0
          ? data.payments
              .slice(0, 10)
              .map(
                (p: any, i: number) =>
                  `${i + 1}. ${p.student} — ${p.type}: ৳${p.amount.toLocaleString()} (${p.status})`
              )
              .join("\n")
          : "কোন পেমেন্ট রেকর্ড নেই।";
      return `💰 **পেমেন্ট সারসংক্ষেপ**\n\n- মোট বাকি: **৳${data.totalDue.toLocaleString()}**\n- মোট পরিশোধিত: **৳${data.totalPaid.toLocaleString()}**\n\n**সাম্প্রতিক পেমেন্ট:**\n${payments}`;
    },
  },
];

// ── Interceptor Logic ───────────────────────────────────────────────────────

export interface InterceptResult {
  reply: string;
  matched: boolean;
}

/**
 * Tries to match user message against known FAQ keywords.
 * Returns a formatted answer if matched, or null if no match found.
 */
export async function tryIntercept(
  message: string,
  userContext: UserContext
): Promise<InterceptResult | null> {
  const normalizedMessage = message.toLowerCase().trim();

  for (const entry of FAQ_ENTRIES) {
    // Check if any keyword matches
    const matched = entry.keywords.some((keyword) =>
      normalizedMessage.includes(keyword.toLowerCase())
    );

    if (!matched) continue;

    // Check role permission
    if (!entry.allowedRoles.includes(userContext.role)) {
      return {
        reply: `⚠️ দুঃখিত, আপনার ভূমিকা (${userContext.role}) দিয়ে এই তথ্য দেখার অনুমতি নেই।`,
        matched: true,
      };
    }

    try {
      // Execute the function directly
      const args = entry.argsBuilder(message);
      const data = await executeFunction(
        entry.functionName,
        args,
        userContext
      );

      return {
        reply: entry.formatResponse(data),
        matched: true,
      };
    } catch (error) {
      console.error(`FAQ interceptor error for ${entry.functionName}:`, error);
      return null; // Fall through to Gemini on error
    }
  }

  return null; // No keyword matched
}
