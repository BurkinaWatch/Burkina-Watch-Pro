import express from "express";
import { registerPracticalOfferRoutes, type PracticalOfferRouteDependencies } from "./practicalOfferRoutes";

export function createPracticalOfferTestApp(dependencies: PracticalOfferRouteDependencies) {
  const app = express();
  app.use(express.json());
  registerPracticalOfferRoutes(app, dependencies);
  return app;
}
