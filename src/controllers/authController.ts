import type { Request, Response } from "express";

import * as authService from "../services/authService.js";
import type { ChangePasswordBody, LoginBody, RegisterBody } from "../validation/schemas.js";

export const register = async (req: Request, res: Response) => {
  const result = await authService.register(req.body as RegisterBody);
  res.status(201).json(result);
};

export const login = async (req: Request, res: Response) => {
  const result = await authService.login(req.body as LoginBody);
  res.json(result);
};

export const me = async (req: Request, res: Response) => {
  const result = await authService.getProfile(req.user?.id as string);
  res.json(result);
};

export const changePassword = async (req: Request, res: Response) => {
  const result = await authService.changePassword(
    req.user?.id as string,
    req.body as ChangePasswordBody,
  );
  res.json({ message: "Password changed successfully", token: result.token });
};
