import express from "express";
import { isAuth } from "../controllers/authController.js";
import { 
  getHistory, 
  sendMessage, 
  getAssistants, 
  clearHistory 
} from "../controllers/chatController.js";

const router = express.Router();

// Send user message and get AI response
router.post("/send", isAuth, sendMessage);

// Get chat history for a specific assistant
router.get("/history", isAuth, getHistory);

// Get all assistants with their summary data
router.get("/assistants", isAuth, getAssistants);


// Clear chat history for a specific assistant
router.delete("/clear/:assistant", isAuth, clearHistory);

export default router;