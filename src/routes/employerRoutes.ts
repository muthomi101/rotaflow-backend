import express from "express";
const router = express.Router();
import * as employerController from "../controllers/employerController";

router.post("/register", employerController.createEmployer);

router.post("/login", employerController.loginEmployer);

router.get("/", employerController.getAllEmployers);

router.get("/:id", employerController.getEmployerById);

router.put("/:id", employerController.updateEmployer);

router.delete("/:id", employerController.deleteEmployer);

export default router;
