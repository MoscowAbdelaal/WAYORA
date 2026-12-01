// Read-only, loopback-only visual QA fixtures. Never use this as an application backend.
import { createServer } from "node:http";

const id = "6712f8a64ed426807929a123";
const pagination = { page: 1, limit: 10, total: 1, totalPages: 1 };
createServer((request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "http://localhost:3107");
  response.setHeader("Access-Control-Allow-Credentials", "true");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  response.setHeader("Content-Type", "application/json");
  if (request.method === "OPTIONS") {
    response.end();
    return;
  }
  if (request.method !== "GET") {
    response.writeHead(405);
    response.end(JSON.stringify({ message: "Visual preview is read-only" }));
    return;
  }
  const path = new URL(request.url, "http://localhost:4107").pathname;
  const fixtures = {
    "/api/auth/me": {
      id,
      name: "Preview Administrator",
      role: "Administrator",
      mustChangePassword: false,
    },
    "/api/admin/accounts": {
      accounts: [
        {
          name: "Preview Traveler",
          email: "preview@example.com",
          role: "Registered User",
          status: "Active",
          registrationDate: "2026-11-27T10:00:00Z",
        },
      ],
      pagination,
    },
    "/api/admin/reports": {
      reports: [
        {
          id,
          contentId: id,
          contentType: "post",
          reporterId: id,
          reason: "Preview report for layout inspection only.",
          status: "Open",
          createdAt: "2026-11-27T10:00:00Z",
          updatedAt: "2026-11-27T10:00:00Z",
        },
      ],
      pagination,
    },
    "/api/admin/audit-logs": {
      auditLogs: [
        {
          id,
          actorId: id,
          targetId: id,
          action: "account_suspended",
          targetType: "account",
          occurredAt: "2026-11-27T10:00:00Z",
        },
      ],
      pagination,
    },
    "/api/admin/bookings": {
      bookings: [],
      pagination: { ...pagination, total: 0, totalPages: 0 },
    },
  };
  const data = fixtures[path];
  if (!data) response.writeHead(404);
  response.end(
    JSON.stringify(
      data ?? { message: "No visual preview fixture for this route" },
    ),
  );
}).listen(4107, "127.0.0.1", () =>
  console.log("Read-only dashboard preview API: http://localhost:4107"),
);
