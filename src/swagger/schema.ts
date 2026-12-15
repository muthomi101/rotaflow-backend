/**
 * @swagger
 * components:
 *   schemas:
 *     Organization:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         name: { type: string, example: "Acme Ltd" }
 *         nationalId: { type: string }
 *         phoneNumber: { type: string }
 *         email: { type: string, format: email }
 *         departmentName: { type: string }
 *         createdAt: { type: string, format: date-time }
 *         updatedAt: { type: string, format: date-time }
 *
 *     User:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         name: { type: string }
 *         email: { type: string, format: email }
 *         role: { type: string, enum: [ADMIN, MANAGER] }
 *         isActive: { type: boolean }
 *         organizationId: { type: string, format: uuid }
 *         createdAt: { type: string, format: date-time }
 *         updatedAt: { type: string, format: date-time }
 *
 *     Employee:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         name: { type: string }
 *         nationalId: { type: string }
 *         phoneNumber: { type: string }
 *         email: { type: string, format: email }
 *         organizationId: { type: string, format: uuid }
 *         roleId: { type: string, format: uuid }
 *         role:
 *           type: object
 *           properties:
 *             id: { type: string, format: uuid }
 *             name: { type: string }
 *             description: { type: string }
 *
 *     Role:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         name: { type: string, example: "Manager" }
 *         description: { type: string, example: "Manages a team of employees" }
 *         minPerDay: { type: integer, minimum: 0, default: 1, description: Minimum employees of this role scheduled to work each day }
 *         organizationId: { type: string, format: uuid }
 *
 *     SchedulePeriod:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         organizationId: { type: string, format: uuid }
 *         name: { type: string, example: "January 2027" }
 *         startDate: { type: string, format: date }
 *         endDate: { type: string, format: date }
 *         status: { type: string, enum: [DRAFT, PUBLISHED] }
 *         createdAt: { type: string, format: date-time }
 *         updatedAt: { type: string, format: date-time }
 *
 *     EmployeeAvailability:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         organizationId: { type: string, format: uuid }
 *         employeeId: { type: string, format: uuid }
 *         startDate: { type: string, format: date }
 *         endDate: { type: string, format: date }
 *         reason: { type: string }
 *
 *     Schedule:
 *       type: object
 *       description: One assignment row returned by the period assignments endpoint
 *       properties:
 *         id: { type: string, format: uuid }
 *         periodId: { type: string, format: uuid }
 *         employeeId: { type: string, format: uuid }
 *         employeeName: { type: string }
 *         employeeRole: { type: string, nullable: true }
 *         roleId: { type: string, format: uuid, nullable: true }
 *         date: { type: string, format: date }
 *         status: { type: string, enum: [work, rest] }
 */
