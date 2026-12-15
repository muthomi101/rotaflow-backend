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
 *         organizationId: { type: string, format: uuid }
 *
 *     Schedule:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         employeeId: { type: string, format: uuid }
 *         employeeName: { type: string }
 *         employeeRole: { type: string }
 *         week: { type: integer, minimum: 1, maximum: 4 }
 *         status: { type: string, enum: [work, rest] }
 */
