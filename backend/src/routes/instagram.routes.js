import express from "express";
import { schedulePost } from "../controllers/instagram.controller.js";
import User from "../models/User.js";
import { generateCaptionFromCloudinaryVideo } from '../services/caption.service.js';

const router = express.Router();

// Dummy user injection for dev
router.use(async (req, res, next) => {
  const user = await User.findOne();
  req.user = user;
  next();
});

router.post("/schedule", schedulePost);

// --- Caption Generation API --- //
router.post('/generate-caption', async (req, res) => {
  try {
    const { videoUrl } = req.body;
    if (!videoUrl) return res.status(400).json({ error: 'videoUrl required' });
    const caption = await generateCaptionFromCloudinaryVideo(videoUrl);
    res.json({ caption });
  } catch (err) {
    // Log error details to backend console for debugging
    console.error("Caption generation error:", err);
    if (err.response && err.response.data) {
      console.error("Response data:", err.response.data);
    }
    res.status(500).json({ error: 'Failed to generate caption', details: err.message });
  }
});

export default router;
