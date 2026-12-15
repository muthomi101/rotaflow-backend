/**
 * OpenAPI document for the Rotaflow API, served at /openapi.json and
 * rendered by Scalar at /api-reference.
 *
 * Hand-maintained from what the code actually does: routes in
 * src/routes/*, validation in src/validation/schemas.ts (via the
 * validate middleware), auth in src/middleware/auth.ts, controllers in
 * src/controllers/*, and prisma/schema.prisma. Keep it in sync when
 * endpoints change; tests/unit/docs.test.ts guards against drift.
 *
 * Auth truth: register and login are public (rate-limited). Every
 * /api/organizations/* route and /api/auth/me + /change-password
 * require a Bearer JWT (8h, verified per request against the database,
 * so deactivation / password change revokes tokens immediately).
 * Organization routes are additionally scoped to the caller's own
 * organization; mutating organization/user routes are ADMIN-only.
 */

const uuidPathParam = (name: string, description: string) => ({
  name,
  in: "path" as const,
  required: true,
  description,
  schema: { type: "string", format: "uuid" },
});

const jsonResponse = (description: string, schema: Record<string, unknown>) => ({
  description,
  content: { "application/json": { schema } },
});

const errorResponse = (description: string) =>
  jsonResponse(description, { $ref: "#/components/schemas/Error" });

const validationErrorResponse = (description = "Validation failed") =>
  jsonResponse(description, { $ref: "#/components/schemas/ValidationError" });

const messageResponse = (description: string) =>
  jsonResponse(description, { $ref: "#/components/schemas/MessageResponse" });

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const body = (schemaName: string, required = true) => ({
  required,
  content: { "application/json": { schema: ref(schemaName) } },
});

/** Applied to every authenticated operation. */
const secured = [{ bearerAuth: [] as string[] }];
const unauthorized = errorResponse("Authentication required, or invalid/expired token");
const forbiddenScope = errorResponse("Access to another organization is forbidden");
const forbiddenRole = errorResponse("Insufficient permissions (ADMIN role required)");
const serverError = errorResponse("Internal server error");
const protectedErrors = { "401": unauthorized, "403": forbiddenScope, "500": serverError };
const adminErrors = { "401": unauthorized, "403": forbiddenRole, "500": serverError };

const organizationIdParam = uuidPathParam("organizationId", "Organization ID");
const userIdParam = uuidPathParam("userId", "User ID");
const employeeIdParam = uuidPathParam("id", "Employee ID");
const availabilityIdParam = uuidPathParam("availabilityId", "Availability ID");
const roleIdParam = uuidPathParam("id", "Role ID");
const periodIdParam = uuidPathParam("periodId", "Schedule period ID");
const orgParams = [organizationIdParam];

const dateString = {
  type: "string",
  format: "date",
  example: "2026-01-05",
  description: "Calendar date in YYYY-MM-DD format",
};

const pageParam = {
  name: "page",
  in: "query" as const,
  required: false,
  description: "Page number (default 1)",
  schema: { type: "integer", minimum: 1, default: 1 },
};
const limitParam = {
  name: "limit",
  in: "query" as const,
  required: false,
  description: "Items per page (default 25, maximum 200; larger values are rejected with 400)",
  schema: { type: "integer", minimum: 1, maximum: 200, default: 25 },
};
const paginationParams = [pageParam, limitParam];
const paginatedSchema = (item: string) => ({
  type: "object",
  required: ["data", "total", "page", "limit"],
  properties: {
    data: { type: "array", items: ref(item) },
    total: { type: "integer" },
    page: { type: "integer", minimum: 1 },
    limit: { type: "integer", minimum: 1, maximum: 200 },
  },
});
const paginationError = errorResponse("Invalid page/limit query parameters, or invalid path UUIDs");

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "Rotaflow API",
    version: "1.0.0",
    description:
      "Workforce scheduling API: organizations, users (ADMIN/MANAGER), employees, roles, " +
      "employee availabilities (leave), and dated schedule periods with deterministic " +
      "generation, per-day role coverage, and a publish lock. " +
      "Register/login are public; all other /api routes require a Bearer JWT for the " +
      "caller's own organization. Request bodies are validated with Zod (strict objects: " +
      "unknown fields are rejected with 400). " +
      "List endpoints accept ?page=&limit= (default page 1, limit 25, max 200) and return " +
      "{data,total,page,limit}. Emails are trimmed and lowercased (they are identity keys).",
  },
  tags: [
    { name: "Auth", description: "Registration, login, profile, password change" },
    { name: "Organizations", description: "Organization profile (ADMIN mutations)" },
    { name: "Users", description: "Organization users (ADMIN only)" },
    { name: "Employees", description: "Employees and their availabilities, per organization" },
    { name: "Roles", description: "Roles with minimum per-day coverage, per organization" },
    { name: "Schedule Periods", description: "Dated periods: generate, publish, assignments" },
    { name: "Health", description: "Root and health-check endpoints" },
  ],
  paths: {
    "/": {
      get: {
        operationId: "getRoot",
        summary: "Root status message",
        tags: ["Health"],
        responses: {
          "200": {
            description: "Backend status",
            content: {
              "text/plain": {
                schema: { type: "string" },
                example: "Rotaflow backend is running.",
              },
            },
          },
        },
      },
    },
    "/health/live": {
      get: {
        operationId: "getHealthLive",
        summary: "Liveness probe (does not touch the database)",
        tags: ["Health"],
        responses: { "200": jsonResponse("Process is alive", ref("HealthLive")) },
      },
    },
    "/health/ready": {
      get: {
        operationId: "getHealthReady",
        summary: "Readiness probe",
        tags: ["Health"],
        responses: {
          "200": jsonResponse("Database reachable", ref("HealthReady")),
          "503": jsonResponse("Database unreachable", ref("HealthReady")),
        },
      },
    },
    "/health": {
      get: {
        operationId: "getHealth",
        summary: "Readiness probe (alias of /health/ready)",
        tags: ["Health"],
        responses: {
          "200": jsonResponse("Database reachable", ref("HealthReady")),
          "503": jsonResponse("Database unreachable", ref("HealthReady")),
        },
      },
    },
    "/api/auth/register": {
      post: {
        operationId: "register",
        summary: "Register a new organization and its first ADMIN user",
        tags: ["Auth"],
        security: [],
        requestBody: body("RegisterRequest"),
        responses: {
          "201": jsonResponse(
            "Organization and ADMIN user created; returns token (8h JWT), user, organization",
            ref("AuthResponse"),
          ),
          "400": validationErrorResponse("Invalid input (e.g. weak password, bad email)"),
          "409": errorResponse("Email or national ID already exists"),
          "429": errorResponse("Too many registration attempts (20 per 15 minutes)"),
          "500": serverError,
        },
      },
    },
    "/api/auth/login": {
      post: {
        operationId: "login",
        summary: "Login with email and password",
        tags: ["Auth"],
        security: [],
        requestBody: body("LoginRequest"),
        responses: {
          "200": jsonResponse(
            "Login successful; returns token (8h JWT), user, organization",
            ref("AuthResponse"),
          ),
          "400": validationErrorResponse(),
          "401": errorResponse("Invalid credentials (including inactive accounts)"),
          "429": errorResponse("Too many login attempts (10 per 15 minutes)"),
          "500": serverError,
        },
      },
    },
    "/api/auth/me": {
      get: {
        operationId: "getProfile",
        summary: "Get the authenticated user's profile and organization",
        tags: ["Auth"],
        security: secured,
        responses: {
          "200": jsonResponse("Current user and organization", ref("ProfileResponse")),
          "401": unauthorized,
          "500": serverError,
        },
      },
    },
    "/api/auth/change-password": {
      post: {
        operationId: "changePassword",
        summary: "Change password (revokes all outstanding tokens; returns a fresh token)",
        tags: ["Auth"],
        security: secured,
        requestBody: body("ChangePasswordRequest"),
        responses: {
          "200": jsonResponse(
            "Password changed; new token returned",
            ref("ChangePasswordResponse"),
          ),
          "400": validationErrorResponse("Validation failed (new password: 8-72 characters)"),
          "401": errorResponse("Current password is incorrect, or token invalid/expired"),
          "500": serverError,
        },
      },
    },
    "/api/organizations/{organizationId}": {
      get: {
        operationId: "getOrganization",
        summary: "Get the caller's organization",
        tags: ["Organizations"],
        security: secured,
        parameters: orgParams,
        responses: {
          "200": jsonResponse("Organization", ref("Organization")),
          "400": validationErrorResponse("organizationId must be a UUID"),
          "404": errorResponse("Organization not found"),
          ...protectedErrors,
        },
      },
      patch: {
        operationId: "updateOrganization",
        summary: "Update the organization (ADMIN only)",
        tags: ["Organizations"],
        security: secured,
        parameters: orgParams,
        requestBody: body("UpdateOrganizationRequest"),
        responses: {
          "200": jsonResponse("Organization updated", ref("OrganizationResponse")),
          "400": validationErrorResponse(),
          "404": errorResponse("Organization not found"),
          ...adminErrors,
        },
      },
      delete: {
        operationId: "deleteOrganization",
        summary: "Delete the organization and all its data (ADMIN only)",
        tags: ["Organizations"],
        security: secured,
        parameters: orgParams,
        responses: {
          "200": messageResponse("Organization deleted"),
          "400": validationErrorResponse("organizationId must be a UUID"),
          ...adminErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/users": {
      post: {
        operationId: "createUser",
        summary: "Create a user in the organization (ADMIN only)",
        tags: ["Users"],
        security: secured,
        parameters: orgParams,
        requestBody: body("CreateUserRequest"),
        responses: {
          "201": jsonResponse("User created", ref("UserResponse")),
          "400": validationErrorResponse(),
          "409": errorResponse("A user with this email already exists"),
          ...adminErrors,
        },
      },
      get: {
        operationId: "listUsers",
        summary: "List users in the organization (ADMIN only, paginated)",
        tags: ["Users"],
        security: secured,
        parameters: [organizationIdParam, ...paginationParams],
        responses: {
          "200": jsonResponse(
            "Paginated list of users (public fields only)",
            ref("PaginatedPublicUser"),
          ),
          "400": validationErrorResponse("organizationId must be a UUID, or invalid page/limit"),
          ...adminErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/users/{userId}": {
      patch: {
        operationId: "updateUser",
        summary: "Update a user's role or active flag (ADMIN only; cannot deactivate yourself)",
        tags: ["Users"],
        security: secured,
        parameters: [organizationIdParam, userIdParam],
        requestBody: body("UpdateUserRequest"),
        responses: {
          "200": jsonResponse("User updated", ref("UserResponse")),
          "400": validationErrorResponse(
            "Validation failed, or cannot deactivate your own account",
          ),
          "404": errorResponse("User not found"),
          ...adminErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/employees": {
      post: {
        operationId: "createEmployee",
        summary: "Create an employee",
        tags: ["Employees"],
        security: secured,
        parameters: orgParams,
        requestBody: body("CreateEmployeeRequest"),
        responses: {
          "201": jsonResponse("Employee created", ref("EmployeeResponse")),
          "400": validationErrorResponse(
            "Validation failed, or roleId is not a role of this organization",
          ),
          "409": errorResponse(
            "An employee with this national ID already exists in the organization",
          ),
          ...protectedErrors,
        },
      },
      get: {
        operationId: "listEmployees",
        summary: "List employees in the organization (paginated)",
        tags: ["Employees"],
        security: secured,
        parameters: [organizationIdParam, ...paginationParams],
        responses: {
          "200": jsonResponse(
            "Paginated list of employees (with role, if any)",
            ref("PaginatedEmployees"),
          ),
          "400": paginationError,
          ...protectedErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/employees/{id}": {
      get: {
        operationId: "getEmployee",
        summary: "Get one employee",
        tags: ["Employees"],
        security: secured,
        parameters: [organizationIdParam, employeeIdParam],
        responses: {
          "200": jsonResponse("Employee (with role, if any)", ref("Employee")),
          "400": validationErrorResponse("id must be a UUID"),
          "404": errorResponse("Employee not found"),
          ...protectedErrors,
        },
      },
      put: {
        operationId: "updateEmployee",
        summary: "Update an employee (only provided fields change)",
        tags: ["Employees"],
        security: secured,
        parameters: [organizationIdParam, employeeIdParam],
        requestBody: body("UpdateEmployeeRequest"),
        responses: {
          "200": jsonResponse("Employee updated", ref("EmployeeResponse")),
          "400": validationErrorResponse(
            "Validation failed, or roleId is not a role of this organization",
          ),
          "404": errorResponse("Employee not found"),
          "409": errorResponse(
            "An employee with this national ID already exists in the organization",
          ),
          ...protectedErrors,
        },
      },
      delete: {
        operationId: "deleteEmployee",
        summary: "Delete an employee (blocked once they appear in a published period)",
        tags: ["Employees"],
        security: secured,
        parameters: [organizationIdParam, employeeIdParam],
        responses: {
          "200": messageResponse("Employee deleted"),
          "400": validationErrorResponse("id must be a UUID"),
          "404": errorResponse("Employee not found"),
          "409": errorResponse(
            "Employee has assignments in a published period and cannot be deleted",
          ),
          ...protectedErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/employees/{id}/availabilities": {
      post: {
        operationId: "createAvailability",
        summary: "Add an availability / leave range for an employee",
        tags: ["Employees"],
        security: secured,
        parameters: [organizationIdParam, employeeIdParam],
        requestBody: body("CreateAvailabilityRequest"),
        responses: {
          "201": jsonResponse(
            "Availability created; employee is rested on these dates during generation",
            ref("AvailabilityResponse"),
          ),
          "400": validationErrorResponse(
            "Validation failed (dates must be valid YYYY-MM-DD, end on/after start)",
          ),
          "404": errorResponse("Employee not found"),
          ...protectedErrors,
        },
      },
      get: {
        operationId: "listAvailabilities",
        summary: "List an employee's availabilities (ordered by start date, paginated)",
        tags: ["Employees"],
        security: secured,
        parameters: [organizationIdParam, employeeIdParam, ...paginationParams],
        responses: {
          "200": jsonResponse("Paginated list of availabilities", ref("PaginatedAvailabilities")),
          "400": paginationError,
          "404": errorResponse("Employee not found"),
          ...protectedErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/employees/{id}/availabilities/{availabilityId}": {
      delete: {
        operationId: "deleteAvailability",
        summary: "Delete one availability range",
        tags: ["Employees"],
        security: secured,
        parameters: [organizationIdParam, employeeIdParam, availabilityIdParam],
        responses: {
          "200": messageResponse("Availability deleted"),
          "400": validationErrorResponse("ids must be UUIDs"),
          "404": errorResponse("Availability not found"),
          ...protectedErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/roles": {
      post: {
        operationId: "createRole",
        summary: "Create a role (minPerDay defaults to 1)",
        tags: ["Roles"],
        security: secured,
        parameters: orgParams,
        requestBody: body("CreateRoleRequest"),
        responses: {
          "201": jsonResponse("Role created", ref("RoleResponse")),
          "400": validationErrorResponse(
            "Validation failed, or a role with this name already exists",
          ),
          ...protectedErrors,
        },
      },
      get: {
        operationId: "listRoles",
        summary: "List roles in the organization (paginated)",
        tags: ["Roles"],
        security: secured,
        parameters: [organizationIdParam, ...paginationParams],
        responses: {
          "200": jsonResponse("Paginated list of roles", ref("PaginatedRoles")),
          "400": paginationError,
          ...protectedErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/roles/{id}": {
      get: {
        operationId: "getRole",
        summary: "Get one role",
        tags: ["Roles"],
        security: secured,
        parameters: [organizationIdParam, roleIdParam],
        responses: {
          "200": jsonResponse("Role", ref("Role")),
          "400": validationErrorResponse("id must be a UUID"),
          "404": errorResponse("Role not found"),
          ...protectedErrors,
        },
      },
      put: {
        operationId: "updateRole",
        summary:
          "Update a role (omitted fields keep current values; name/minPerDay locked once used in a published schedule)",
        tags: ["Roles"],
        security: secured,
        parameters: [organizationIdParam, roleIdParam],
        requestBody: body("UpdateRoleRequest"),
        responses: {
          "200": jsonResponse("Role updated", ref("RoleResponse")),
          "400": validationErrorResponse(),
          "404": errorResponse("Role not found"),
          "409": errorResponse(
            "A role with this name already exists, or the role is used by a published schedule and its name/coverage minimum cannot be changed",
          ),
          ...protectedErrors,
        },
      },
      delete: {
        operationId: "deleteRole",
        summary:
          "Delete a role (employees referencing it have their role cleared; blocked once used in a published schedule)",
        tags: ["Roles"],
        security: secured,
        parameters: [organizationIdParam, roleIdParam],
        responses: {
          "200": messageResponse("Role deleted"),
          "400": validationErrorResponse("id must be a UUID"),
          "404": errorResponse("Role not found"),
          "409": errorResponse("Role is used by a published schedule and cannot be deleted"),
          ...protectedErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/schedule-periods": {
      post: {
        operationId: "createPeriod",
        summary:
          "Create a dated schedule period (DRAFT, max 366 days, must not overlap another period)",
        tags: ["Schedule Periods"],
        security: secured,
        parameters: orgParams,
        requestBody: body("CreatePeriodRequest"),
        responses: {
          "201": jsonResponse("Schedule period created", ref("PeriodResponse")),
          "400": validationErrorResponse(
            "Invalid dates, end before start, or period over 366 days",
          ),
          "409": errorResponse("Overlaps an existing period for this organization"),
          ...protectedErrors,
        },
      },
      get: {
        operationId: "listPeriods",
        summary: "List schedule periods (ordered by start date, paginated)",
        tags: ["Schedule Periods"],
        security: secured,
        parameters: [organizationIdParam, ...paginationParams],
        responses: {
          "200": jsonResponse(
            "Paginated list of periods (with assignment counts)",
            ref("PaginatedSchedulePeriods"),
          ),
          "400": paginationError,
          ...protectedErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/schedule-periods/{periodId}": {
      get: {
        operationId: "getPeriod",
        summary: "Get one schedule period",
        tags: ["Schedule Periods"],
        security: secured,
        parameters: [organizationIdParam, periodIdParam],
        responses: {
          "200": jsonResponse("Schedule period", ref("SchedulePeriod")),
          "400": validationErrorResponse("periodId must be a UUID"),
          "404": errorResponse("Schedule period not found"),
          ...protectedErrors,
        },
      },
      patch: {
        operationId: "updatePeriod",
        summary: "Update a DRAFT period (published periods are locked)",
        tags: ["Schedule Periods"],
        security: secured,
        parameters: [organizationIdParam, periodIdParam],
        requestBody: body("UpdatePeriodRequest"),
        responses: {
          "200": jsonResponse("Schedule period updated", ref("PeriodResponse")),
          "400": validationErrorResponse("Invalid dates or end before start"),
          "404": errorResponse("Schedule period not found"),
          "409": errorResponse(
            "Published periods cannot be modified, or the new range overlaps another period",
          ),
          ...protectedErrors,
        },
      },
      delete: {
        operationId: "deletePeriod",
        summary: "Delete a DRAFT period (published periods are locked)",
        tags: ["Schedule Periods"],
        security: secured,
        parameters: [organizationIdParam, periodIdParam],
        responses: {
          "200": messageResponse("Schedule period deleted"),
          "400": validationErrorResponse("periodId must be a UUID"),
          "404": errorResponse("Schedule period not found"),
          "409": errorResponse("Published periods cannot be deleted"),
          ...protectedErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/schedule-periods/{periodId}/generate": {
      post: {
        operationId: "generatePeriod",
        summary: "Generate (or regenerate) assignments for a DRAFT period",
        tags: ["Schedule Periods"],
        security: secured,
        parameters: [organizationIdParam, periodIdParam],
        requestBody: body("GeneratePeriodRequest", false),
        responses: {
          "201": jsonResponse(
            "Schedule generated; previous assignments replaced atomically",
            ref("GeneratePeriodResponse"),
          ),
          "400": validationErrorResponse(),
          "404": errorResponse("Schedule period not found, or no employees found"),
          "409": errorResponse(
            "Period is published and cannot be regenerated, or the period changed during generation (retry)",
          ),
          "422": jsonResponse(
            "Minimum per-day role coverage cannot be met; nothing persisted",
            ref("GenerateUnfilledError"),
          ),
          "429": errorResponse("Too many generation requests (30 per 15 minutes)"),
          ...protectedErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/schedule-periods/{periodId}/publish": {
      post: {
        operationId: "publishPeriod",
        summary:
          "Publish a period with complete, in-range, coverage-meeting assignments (locks edits/regeneration; idempotent)",
        tags: ["Schedule Periods"],
        security: secured,
        parameters: [organizationIdParam, periodIdParam],
        responses: {
          "200": jsonResponse("Schedule period published", ref("PeriodResponse")),
          "400": validationErrorResponse("periodId must be a UUID"),
          "404": errorResponse("Schedule period not found"),
          "409": errorResponse(
            "No assignments generated yet, or assignments are stale/incomplete for the period dates (regenerate first)",
          ),
          "422": jsonResponse(
            "Assignments would miss minimum per-day role coverage",
            ref("GenerateUnfilledError"),
          ),
          ...protectedErrors,
        },
      },
    },
    "/api/organizations/{organizationId}/schedule-periods/{periodId}/assignments": {
      get: {
        operationId: "listAssignments",
        summary: "List assignments for a period, optionally within from/to dates (paginated)",
        tags: ["Schedule Periods"],
        security: secured,
        parameters: [
          organizationIdParam,
          periodIdParam,
          {
            name: "from",
            in: "query",
            required: false,
            description: "Start date (YYYY-MM-DD); clamped to the period, defaults to period start",
            schema: dateString,
          },
          {
            name: "to",
            in: "query",
            required: false,
            description: "End date (YYYY-MM-DD); clamped to the period, defaults to period end",
            schema: dateString,
          },
          ...paginationParams,
        ],
        responses: {
          "200": jsonResponse(
            "Paginated assignments ordered by date then employee",
            ref("PaginatedAssignments"),
          ),
          "400": validationErrorResponse(
            "Query dates must be valid YYYY-MM-DD dates, or invalid page/limit",
          ),
          "404": errorResponse("Schedule period not found"),
          ...protectedErrors,
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description:
          "JWT from register/login (8h expiry). Paste the token returned by login; scope is the token's organization.",
      },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string" },
          requestId: {
            type: "string",
            description: "Correlation id, present on errors from the central error handler",
          },
        },
      },
      ValidationError: {
        type: "object",
        required: ["message", "details"],
        properties: {
          message: { type: "string", example: "Validation failed" },
          details: {
            type: "array",
            items: {
              type: "object",
              required: ["path", "message"],
              properties: { path: { type: "string" }, message: { type: "string" } },
            },
          },
          requestId: { type: "string" },
        },
      },
      MessageResponse: {
        type: "object",
        required: ["message"],
        properties: { message: { type: "string" } },
      },
      Organization: {
        type: "object",
        required: [
          "id",
          "name",
          "nationalId",
          "phoneNumber",
          "email",
          "departmentName",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          nationalId: { type: "string" },
          phoneNumber: { type: "string" },
          email: { type: ["string", "null"] },
          departmentName: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      PublicUser: {
        type: "object",
        description: "User representation; never includes password hash or tokenVersion",
        required: [
          "id",
          "name",
          "email",
          "role",
          "isActive",
          "organizationId",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          email: { type: "string", format: "email" },
          role: { type: "string", enum: ["ADMIN", "MANAGER"] },
          isActive: { type: "boolean" },
          organizationId: { type: "string", format: "uuid" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      AuthResponse: {
        type: "object",
        required: ["token", "user", "organization"],
        properties: {
          token: { type: "string", description: "JWT (8h expiry)" },
          user: ref("PublicUser"),
          organization: ref("Organization"),
        },
      },
      ProfileResponse: {
        type: "object",
        required: ["user", "organization"],
        properties: { user: ref("PublicUser"), organization: ref("Organization") },
      },
      ChangePasswordResponse: {
        type: "object",
        required: ["message", "token"],
        properties: {
          message: { type: "string", example: "Password changed successfully" },
          token: { type: "string", description: "Fresh JWT; previous tokens are revoked" },
        },
      },
      RegisterRequest: {
        type: "object",
        additionalProperties: false,
        required: [
          "name",
          "email",
          "password",
          "nationalId",
          "phoneNumber",
          "organizationName",
          "departmentName",
        ],
        properties: {
          name: { type: "string", example: "Jane Admin" },
          email: { type: "string", format: "email", example: "jane@example.com" },
          password: {
            type: "string",
            format: "password",
            minLength: 8,
            maxLength: 72,
            example: "strong-password",
          },
          nationalId: { type: "string", example: "ORG-NATIONAL-ID" },
          phoneNumber: { type: "string", example: "+254700000000" },
          organizationName: { type: "string", example: "Acme Ltd" },
          departmentName: { type: "string", example: "Operations" },
        },
      },
      LoginRequest: {
        type: "object",
        additionalProperties: false,
        required: ["email", "password"],
        properties: {
          email: { type: "string", format: "email" },
          password: { type: "string", format: "password" },
        },
      },
      ChangePasswordRequest: {
        type: "object",
        additionalProperties: false,
        required: ["currentPassword", "newPassword"],
        properties: {
          currentPassword: { type: "string", format: "password" },
          newPassword: { type: "string", format: "password", minLength: 8, maxLength: 72 },
        },
      },
      UpdateOrganizationRequest: {
        type: "object",
        additionalProperties: false,
        description: "All fields optional; only provided fields change",
        properties: {
          name: { type: "string" },
          departmentName: { type: "string" },
          phoneNumber: { type: "string" },
          email: { type: "string", format: "email" },
        },
      },
      OrganizationResponse: {
        type: "object",
        required: ["message", "organization"],
        properties: { message: { type: "string" }, organization: ref("Organization") },
      },
      CreateUserRequest: {
        type: "object",
        additionalProperties: false,
        required: ["name", "email", "password"],
        properties: {
          name: { type: "string" },
          email: { type: "string", format: "email" },
          password: { type: "string", format: "password", minLength: 8, maxLength: 72 },
          role: { type: "string", enum: ["ADMIN", "MANAGER"], default: "MANAGER" },
        },
      },
      UpdateUserRequest: {
        type: "object",
        additionalProperties: false,
        description: "All fields optional",
        properties: {
          role: { type: "string", enum: ["ADMIN", "MANAGER"] },
          isActive: { type: "boolean" },
        },
      },
      UserResponse: {
        type: "object",
        required: ["message", "user"],
        properties: { message: { type: "string" }, user: ref("PublicUser") },
      },
      EmployeeRole: {
        type: "object",
        required: ["id", "name", "description"],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          description: { type: ["string", "null"] },
        },
      },
      Employee: {
        type: "object",
        required: [
          "id",
          "name",
          "nationalId",
          "phoneNumber",
          "email",
          "roleId",
          "role",
          "organizationId",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          nationalId: { type: "string" },
          phoneNumber: { type: ["string", "null"] },
          email: { type: ["string", "null"] },
          roleId: { type: ["string", "null"], format: "uuid" },
          role: { anyOf: [ref("EmployeeRole"), { type: "null" }] },
          organizationId: { type: "string", format: "uuid" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      CreateEmployeeRequest: {
        type: "object",
        additionalProperties: false,
        required: ["name", "nationalId"],
        properties: {
          name: { type: "string" },
          nationalId: { type: "string" },
          phoneNumber: { type: "string" },
          email: { type: "string", format: "email" },
          roleId: {
            type: "string",
            format: "uuid",
            description: "Must be a role in the same organization",
          },
        },
      },
      UpdateEmployeeRequest: {
        type: "object",
        additionalProperties: false,
        description: "All fields optional; only provided fields change",
        properties: {
          name: { type: "string" },
          nationalId: { type: "string" },
          phoneNumber: { type: "string" },
          email: { type: "string", format: "email" },
          roleId: { type: "string", format: "uuid" },
        },
      },
      EmployeeResponse: {
        type: "object",
        required: ["message", "employee"],
        properties: { message: { type: "string" }, employee: ref("Employee") },
      },
      Availability: {
        type: "object",
        required: [
          "id",
          "organizationId",
          "employeeId",
          "startDate",
          "endDate",
          "reason",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          organizationId: { type: "string", format: "uuid" },
          employeeId: { type: "string", format: "uuid" },
          startDate: {
            type: "string",
            format: "date-time",
            description: "Midnight UTC on the start date",
          },
          endDate: {
            type: "string",
            format: "date-time",
            description: "Midnight UTC on the end date (inclusive)",
          },
          reason: { type: ["string", "null"] },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      CreateAvailabilityRequest: {
        type: "object",
        additionalProperties: false,
        required: ["startDate", "endDate"],
        properties: {
          startDate: dateString,
          endDate: dateString,
          reason: { type: "string", maxLength: 255 },
        },
      },
      AvailabilityResponse: {
        type: "object",
        required: ["message", "availability"],
        properties: { message: { type: "string" }, availability: ref("Availability") },
      },
      Role: {
        type: "object",
        required: [
          "id",
          "name",
          "description",
          "minPerDay",
          "organizationId",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string", example: "Manager" },
          description: { type: ["string", "null"] },
          minPerDay: {
            type: "integer",
            minimum: 0,
            maximum: 100,
            description: "Minimum employees of this role required per day during generation",
          },
          organizationId: { type: "string", format: "uuid" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      CreateRoleRequest: {
        type: "object",
        additionalProperties: false,
        required: ["name"],
        properties: {
          name: { type: "string" },
          description: { type: "string" },
          minPerDay: { type: "integer", minimum: 0, maximum: 100, default: 1 },
        },
      },
      UpdateRoleRequest: {
        type: "object",
        additionalProperties: false,
        description: "All fields optional; omitted fields keep current values",
        properties: {
          name: { type: "string" },
          description: { type: "string" },
          minPerDay: { type: "integer", minimum: 0, maximum: 100 },
        },
      },
      RoleResponse: {
        type: "object",
        required: ["message", "role"],
        properties: { message: { type: "string" }, role: ref("Role") },
      },
      SchedulePeriod: {
        type: "object",
        required: [
          "id",
          "organizationId",
          "name",
          "startDate",
          "endDate",
          "status",
          "createdAt",
          "updatedAt",
          "_count",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          organizationId: { type: "string", format: "uuid" },
          name: { type: "string" },
          startDate: {
            type: "string",
            format: "date-time",
            description: "Midnight UTC on the first day",
          },
          endDate: {
            type: "string",
            format: "date-time",
            description: "Midnight UTC on the last day (inclusive)",
          },
          status: { type: "string", enum: ["DRAFT", "PUBLISHED"] },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          _count: {
            type: "object",
            required: ["schedules"],
            properties: { schedules: { type: "integer" } },
          },
        },
      },
      CreatePeriodRequest: {
        type: "object",
        additionalProperties: false,
        required: ["name", "startDate", "endDate"],
        properties: { name: { type: "string" }, startDate: dateString, endDate: dateString },
      },
      UpdatePeriodRequest: {
        type: "object",
        additionalProperties: false,
        description: "All fields optional; DRAFT periods only",
        properties: { name: { type: "string" }, startDate: dateString, endDate: dateString },
      },
      PeriodResponse: {
        type: "object",
        required: ["message", "period"],
        properties: { message: { type: "string" }, period: ref("SchedulePeriod") },
      },
      GeneratePeriodRequest: {
        type: "object",
        additionalProperties: false,
        description: "Optional; defaults minRestDaysPerWeek=1, maxConsecutiveWorkDays=6",
        properties: {
          minRestDaysPerWeek: {
            type: "integer",
            minimum: 0,
            maximum: 6,
            default: 1,
            description: "Minimum rest days per aligned 7-day block",
          },
          maxConsecutiveWorkDays: {
            type: "integer",
            minimum: 1,
            maximum: 14,
            default: 6,
            description: "Rest day forced after this many consecutive work days",
          },
        },
      },
      GeneratePeriodResponse: {
        type: "object",
        required: ["message", "periodId", "assignmentsCreated", "days", "employees"],
        properties: {
          message: { type: "string", example: "Schedule generated" },
          periodId: { type: "string", format: "uuid" },
          assignmentsCreated: {
            type: "integer",
            description: "One row per employee per day in the period",
          },
          days: { type: "integer" },
          employees: { type: "integer" },
        },
      },
      GenerateUnfilledError: {
        type: "object",
        required: ["message", "details"],
        properties: {
          message: { type: "string", example: "Cannot meet minimum per-day role coverage" },
          details: {
            type: "array",
            items: {
              type: "object",
              required: ["date", "roleId", "roleName", "missing"],
              properties: {
                date: { type: "string", format: "date" },
                roleId: { type: "string", format: "uuid" },
                roleName: { type: "string" },
                missing: { type: "integer" },
              },
            },
          },
          requestId: { type: "string" },
        },
      },
      Assignment: {
        type: "object",
        required: [
          "id",
          "periodId",
          "employeeId",
          "employeeName",
          "employeeRole",
          "roleId",
          "date",
          "status",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          periodId: { type: "string", format: "uuid" },
          employeeId: { type: "string", format: "uuid" },
          employeeName: { type: "string" },
          employeeRole: {
            type: ["string", "null"],
            description: "Role name snapshotted at generation time, or null",
          },
          roleId: { type: ["string", "null"], format: "uuid" },
          date: { type: "string", format: "date", example: "2026-01-05" },
          status: { type: "string", enum: ["work", "rest"] },
        },
      },
      PaginatedPublicUser: paginatedSchema("PublicUser"),
      PaginatedEmployees: paginatedSchema("Employee"),
      PaginatedAvailabilities: paginatedSchema("Availability"),
      PaginatedRoles: paginatedSchema("Role"),
      PaginatedSchedulePeriods: paginatedSchema("SchedulePeriod"),
      PaginatedAssignments: paginatedSchema("Assignment"),
      HealthLive: {
        type: "object",
        required: ["status", "timestamp"],
        properties: {
          status: { type: "string", enum: ["ok"] },
          timestamp: { type: "string", format: "date-time" },
        },
      },
      HealthReady: {
        type: "object",
        required: ["status", "db", "timestamp"],
        properties: {
          status: { type: "string", enum: ["ready", "not_ready"] },
          db: { type: "string", enum: ["up", "down"] },
          timestamp: { type: "string", format: "date-time" },
        },
      },
    },
  },
};

export type OpenApiSpec = typeof openApiSpec;
