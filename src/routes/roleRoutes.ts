import express from "express";
const router = express.Router({ mergeParams: true });

import * as roleController from "../controllers/roleController";

router.post("/", roleController.createRole);

router.get("/", roleController.getRoles);

router.get("/:id", roleController.getRoleById);

router.put("/:id", roleController.updateRole);

router.delete("/:id", roleController.deleteRole);

export default router;
