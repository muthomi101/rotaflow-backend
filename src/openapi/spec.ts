/**
 * OpenAPI document for the Rotaflow API, served at /openapi.json and
 * rendered by Scalar at /api-reference.
 *
 * This is a hand-maintained transcription of what the routes and
 * controllers actually do (see src/routes/*, src/controllers/* and
 * prisma/schema.prisma) — not of any previous Swagger annotations.
 * Keep it in sync when endpoints change; tests/unit/docs.test.ts
 * asserts the documented paths match the mounted routes.
 *
 * Note on truth-in-documentation: this API issues JWTs on register and
 * login, but no route currently verifies a token, and request bodies
 * are not schema-validated beyond the manual missing-field checks in
 * the employer controller. The spec deliberately declares no security
 * scheme and no validation errors that never occur; missing
 * Prisma-required fields surface as 500s from the controllers.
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

const serverErrorResponse = errorResponse("Server error");

const messageResponse = (description: string) =>
  jsonResponse(description, { $ref: "#/components/schemas/MessageResponse" });

const employerIdParam = uuidPathParam("employerId", "Employer ID");
const employerParam = uuidPathParam("id", "Employer ID");
const employeeParam = uuidPathParam("id", "Employee ID");
const roleParam = uuidPathParam("id", "Role ID");

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "Rotaflow API",
    version: "1.0.0",
    description:
      "API documentation for the Rotaflow Employee Scheduling System. " +
      "JWTs are issued on register/login but no route currently enforces authentication.",
  },
  tags: [
    { name: "Employers", description: "Employer registration, login and CRUD" },
    { name: "Employees", description: "Employee management under an employer" },
    { name: "Roles", description: "Role management within an employer" },
    { name: "Schedules", description: "Four-week work/rest schedule generation" },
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
    "/health": {
      get: {
        operationId: "getHealth",
        summary: "Readiness probe (alias of /health/ready)",
        tags: ["Health"],
        responses: {
          "200": jsonResponse("Database reachable", {
            $ref: "#/components/schemas/HealthReady",
          }),
          "503": jsonResponse("Database unreachable", {
            $ref: "#/components/schemas/HealthReady",
          }),
        },
      },
    },
    "/health/live": {
      get: {
        operationId: "getHealthLive",
        summary: "Liveness probe (does not touch the database)",
        tags: ["Health"],
        responses: {
          "200": jsonResponse("Process is alive", {
            $ref: "#/components/schemas/HealthLive",
          }),
        },
      },
    },
    "/health/ready": {
      get: {
        operationId: "getHealthReady",
        summary: "Readiness probe",
        tags: ["Health"],
        responses: {
          "200": jsonResponse("Database reachable", {
            $ref: "#/components/schemas/HealthReady",
          }),
          "503": jsonResponse("Database unreachable", {
            $ref: "#/components/schemas/HealthReady",
          }),
        },
      },
    },
    "/api/employers/register": {
      post: {
        operationId: "registerEmployer",
        summary: "Register a new employer",
        tags: ["Employers"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RegisterEmployerRequest" },
            },
          },
        },
        responses: {
          "201": jsonResponse("Employer created; returns a JWT (1d expiry)", {
            $ref: "#/components/schemas/RegisterEmployerResponse",
          }),
          "400": errorResponse("Missing required fields, or malformed JSON"),
          "409": errorResponse("An employer with this National ID already exists"),
          "500": serverErrorResponse,
        },
      },
    },
    "/api/employers/login": {
      post: {
        operationId: "loginEmployer",
        summary: "Login with National ID and password",
        tags: ["Employers"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginRequest" },
            },
          },
        },
        responses: {
          "200": jsonResponse("Login successful; returns a JWT (8h expiry)", {
            $ref: "#/components/schemas/LoginResponse",
          }),
          "400": errorResponse("Missing National ID or password, or malformed JSON"),
          "401": errorResponse("Invalid credentials"),
          "500": serverErrorResponse,
        },
      },
    },
    "/api/employers": {
      get: {
        operationId: "listEmployers",
        summary: "Get all employers",
        tags: ["Employers"],
        responses: {
          "200": jsonResponse("List of employers (public fields only)", {
            type: "array",
            items: { $ref: "#/components/schemas/Employer" },
          }),
          "500": serverErrorResponse,
        },
      },
    },
    "/api/employers/{id}": {
      get: {
        operationId: "getEmployer",
        summary: "Get employer by ID",
        tags: ["Employers"],
        parameters: [employerParam],
        responses: {
          "200": jsonResponse("Employer data (public fields only)", {
            $ref: "#/components/schemas/Employer",
          }),
          "404": errorResponse("Employer not found"),
          "500": serverErrorResponse,
        },
      },
      put: {
        operationId: "updateEmployer",
        summary: "Update employer",
        tags: ["Employers"],
        parameters: [employerParam],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UpdateEmployerRequest" },
            },
          },
        },
        responses: {
          "200": messageResponse("Employer updated successfully"),
          "404": errorResponse("Employer not found"),
          "500": serverErrorResponse,
        },
      },
      delete: {
        operationId: "deleteEmployer",
        summary: "Delete employer",
        tags: ["Employers"],
        parameters: [employerParam],
        responses: {
          "200": messageResponse("Employer deleted"),
          "404": errorResponse("Employer not found"),
          "500": serverErrorResponse,
        },
      },
    },
    "/api/employers/{employerId}/employees": {
      post: {
        operationId: "createEmployee",
        summary: "Create a new employee under an employer",
        tags: ["Employees"],
        parameters: [employerIdParam],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/CreateEmployeeRequest" },
            },
          },
        },
        responses: {
          "201": jsonResponse("Employee created", {
            $ref: "#/components/schemas/EmployeeResponse",
          }),
          "400": errorResponse("Role not found for this employer"),
          "404": errorResponse("Employer not found"),
          "500": serverErrorResponse,
        },
      },
      get: {
        operationId: "listEmployees",
        summary: "Get all employees under an employer",
        tags: ["Employees"],
        parameters: [employerIdParam],
        responses: {
          "200": jsonResponse("List of employees (with their role, if any)", {
            type: "array",
            items: { $ref: "#/components/schemas/Employee" },
          }),
          "404": errorResponse("Employer not found"),
          "500": serverErrorResponse,
        },
      },
    },
    "/api/employers/{employerId}/employees/{id}": {
      get: {
        operationId: "getEmployee",
        summary: "Get a single employee under an employer",
        tags: ["Employees"],
        parameters: [employerIdParam, employeeParam],
        responses: {
          "200": jsonResponse("Employee details (with their role, if any)", {
            $ref: "#/components/schemas/Employee",
          }),
          "404": errorResponse("Employer not found, or employee not found"),
          "500": serverErrorResponse,
        },
      },
      put: {
        operationId: "updateEmployee",
        summary: "Update an employee's details",
        tags: ["Employees"],
        parameters: [employerIdParam, employeeParam],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UpdateEmployeeRequest" },
            },
          },
        },
        responses: {
          "200": jsonResponse("Employee updated", {
            $ref: "#/components/schemas/EmployeeResponse",
          }),
          "400": errorResponse("Role not found for this employer"),
          "404": errorResponse("Employee not found for this employer"),
          "500": serverErrorResponse,
        },
      },
      delete: {
        operationId: "deleteEmployee",
        summary: "Delete an employee under an employer (also deletes their schedule entries)",
        tags: ["Employees"],
        parameters: [employerIdParam, employeeParam],
        responses: {
          "200": messageResponse("Employee deleted"),
          "404": errorResponse("Employee not found"),
          "500": serverErrorResponse,
        },
      },
    },
    "/api/employers/{employerId}/roles": {
      post: {
        operationId: "createRole",
        summary: "Create a new role for an employer",
        tags: ["Roles"],
        parameters: [employerIdParam],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/CreateRoleRequest" },
            },
          },
        },
        responses: {
          "201": jsonResponse("Role created", {
            $ref: "#/components/schemas/RoleResponse",
          }),
          "400": errorResponse("A role with this name already exists for this employer"),
          "500": serverErrorResponse,
        },
      },
      get: {
        operationId: "listRoles",
        summary: "Get all roles for an employer (empty list for an unknown employer)",
        tags: ["Roles"],
        parameters: [employerIdParam],
        responses: {
          "200": jsonResponse("List of roles", {
            type: "array",
            items: { $ref: "#/components/schemas/Role" },
          }),
          "500": serverErrorResponse,
        },
      },
    },
    "/api/employers/{employerId}/roles/{id}": {
      get: {
        operationId: "getRole",
        summary: "Get a specific role by ID",
        tags: ["Roles"],
        parameters: [employerIdParam, roleParam],
        responses: {
          "200": jsonResponse("Role found", { $ref: "#/components/schemas/Role" }),
          "404": errorResponse("Role not found"),
          "500": serverErrorResponse,
        },
      },
      put: {
        operationId: "updateRole",
        summary: "Update a role by ID",
        tags: ["Roles"],
        parameters: [employerIdParam, roleParam],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UpdateRoleRequest" },
            },
          },
        },
        responses: {
          "200": jsonResponse("Role updated", {
            $ref: "#/components/schemas/RoleResponse",
          }),
          "404": errorResponse("Role not found"),
          "500": serverErrorResponse,
        },
      },
      delete: {
        operationId: "deleteRole",
        summary: "Delete a role by ID (employees referencing it get their role cleared)",
        tags: ["Roles"],
        parameters: [employerIdParam, roleParam],
        responses: {
          "200": messageResponse("Role deleted"),
          "404": errorResponse("Role not found"),
          "500": serverErrorResponse,
        },
      },
    },
    "/api/employers/{employerId}/schedule": {
      post: {
        operationId: "generateSchedule",
        summary: "Generate the four-week schedule, replacing any existing one",
        tags: ["Schedules"],
        parameters: [employerIdParam],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/GenerateScheduleRequest" },
            },
          },
        },
        responses: {
          "201": jsonResponse("Monthly schedule created", {
            $ref: "#/components/schemas/GenerateScheduleResponse",
          }),
          "404": errorResponse("No employees found for this employer"),
          "500": errorResponse("Internal server error"),
        },
      },
    },
  },
  components: {
    schemas: {
      Error: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string" },
          requestId: {
            type: "string",
            description: "Present on errors raised through the central error handler",
          },
        },
      },
      MessageResponse: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string" },
        },
      },
      Employer: {
        type: "object",
        description: "Public employer representation (never includes the password hash)",
        required: [
          "id",
          "name",
          "nationalId",
          "phoneNumber",
          "email",
          "organizationName",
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
          organizationName: { type: "string" },
          departmentName: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      RegisterEmployerRequest: {
        type: "object",
        required: [
          "name",
          "nationalId",
          "phoneNumber",
          "organizationName",
          "departmentName",
          "password",
        ],
        properties: {
          name: { type: "string", example: "John Doe" },
          nationalId: { type: "string", example: "123456789" },
          phoneNumber: { type: "string", example: "+254712345678" },
          email: { type: "string", example: "john@example.com" },
          organizationName: { type: "string", example: "Acme Ltd" },
          departmentName: { type: "string", example: "IT Department" },
          password: { type: "string", format: "password", example: "strongpassword" },
        },
      },
      RegisterEmployerResponse: {
        type: "object",
        required: [
          "token",
          "id",
          "name",
          "nationalId",
          "phoneNumber",
          "email",
          "organizationName",
          "departmentName",
        ],
        properties: {
          token: { type: "string", description: "JWT for the new employer (1d expiry)" },
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          nationalId: { type: "string" },
          phoneNumber: { type: "string" },
          email: { type: ["string", "null"] },
          organizationName: { type: "string" },
          departmentName: { type: "string" },
        },
      },
      LoginRequest: {
        type: "object",
        required: ["nationalId", "password"],
        properties: {
          nationalId: { type: "string", example: "123456789" },
          password: { type: "string", format: "password", example: "strongpassword" },
        },
      },
      LoginResponse: {
        type: "object",
        required: ["message", "employerId", "token"],
        properties: {
          message: { type: "string", example: "Employer logged in successfully" },
          employerId: { type: "string", format: "uuid" },
          token: { type: "string", description: "JWT (8h expiry)" },
        },
      },
      UpdateEmployerRequest: {
        type: "object",
        description: "All fields optional; only provided fields are updated",
        properties: {
          name: { type: "string" },
          phoneNumber: { type: "string" },
          email: { type: ["string", "null"] },
          organizationName: { type: "string" },
          departmentName: { type: "string" },
          password: { type: "string", format: "password" },
        },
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
          "employerId",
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
          role: {
            description: "The employee's role, or null when roleId is not set",
            anyOf: [{ $ref: "#/components/schemas/EmployeeRole" }, { type: "null" }],
          },
          employerId: { type: "string", format: "uuid" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      CreateEmployeeRequest: {
        type: "object",
        required: ["name", "nationalId"],
        properties: {
          name: { type: "string" },
          nationalId: { type: "string" },
          phoneNumber: { type: "string" },
          email: { type: "string" },
          roleId: {
            type: "string",
            format: "uuid",
            description: "Must belong to the same employer when provided",
          },
        },
      },
      UpdateEmployeeRequest: {
        type: "object",
        description: "All fields optional; only provided fields are updated",
        properties: {
          name: { type: "string" },
          nationalId: { type: "string" },
          phoneNumber: { type: "string" },
          email: { type: ["string", "null"] },
          roleId: { type: ["string", "null"], format: "uuid" },
        },
      },
      EmployeeResponse: {
        type: "object",
        required: ["message", "employee"],
        properties: {
          message: { type: "string" },
          employee: { $ref: "#/components/schemas/Employee" },
        },
      },
      Role: {
        type: "object",
        required: ["id", "name", "description", "employerId", "createdAt", "updatedAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string", example: "Manager" },
          description: { type: ["string", "null"], example: "Manages a team of employees" },
          employerId: { type: "string", format: "uuid" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      CreateRoleRequest: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", example: "Manager" },
          description: { type: "string", example: "Manages a team of employees" },
        },
      },
      UpdateRoleRequest: {
        type: "object",
        description: "Omitted fields keep their current values",
        properties: {
          name: { type: "string" },
          description: { type: ["string", "null"] },
        },
      },
      RoleResponse: {
        type: "object",
        required: ["message", "role"],
        properties: {
          message: { type: "string" },
          role: { $ref: "#/components/schemas/Role" },
        },
      },
      GenerateScheduleRequest: {
        type: "object",
        properties: {
          restPerWeek: {
            type: "integer",
            example: 2,
            description:
              "Soft cap on employees sharing a rest week (up to 10 retries per employee, then accepted anyway). Omit to assign rest weeks at random.",
          },
        },
      },
      ScheduleEntry: {
        type: "object",
        required: ["id", "employeeId", "employeeName", "employeeRole", "status", "week"],
        properties: {
          id: { type: "string", format: "uuid" },
          employeeId: { type: "string", format: "uuid" },
          employeeName: { type: "string" },
          employeeRole: { type: "string", description: '"N/A" when the employee has no role' },
          status: { type: "string", enum: ["work", "rest"] },
          week: { type: "integer", minimum: 1, maximum: 4 },
        },
      },
      GenerateScheduleResponse: {
        type: "object",
        required: ["message", "schedule"],
        properties: {
          message: { type: "string", example: "Monthly schedule created" },
          schedule: {
            type: "array",
            items: { $ref: "#/components/schemas/ScheduleEntry" },
            description: "One entry per employee per week (weeks 1-4)",
          },
        },
      },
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
