import express from "express";
const router = express.Router({ mergeParams: true });
import * as employeeController from "../controllers/employeeController";

router.post("/", employeeController.createEmployee);

router.get("/", employeeController.getEmployees);

router.get("/:id", employeeController.getEmployeeById);

router.put("/:id", employeeController.updateEmployee);

router.delete("/:id", employeeController.deleteEmployee);

export default router;
