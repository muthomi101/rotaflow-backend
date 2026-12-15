import express from "express";

import * as roleController from "../controllers/roleController.js";
import { validate } from "../middleware/validate.js";
import { createRoleSchema, roleParamsSchema, updateRoleSchema } from "../validation/schemas.js";

const router = express.Router({ mergeParams: true });

const idParams = validate({ params: roleParamsSchema });

router.post("/", validate({ body: createRoleSchema }), roleController.createRole);
router.get("/", roleController.getRoles);

router.get("/:id", idParams, roleController.getRoleById);
router.put("/:id", idParams, validate({ body: updateRoleSchema }), roleController.updateRole);
router.delete("/:id", idParams, roleController.deleteRole);

export default router;
