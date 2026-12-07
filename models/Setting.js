import mongoose from "mongoose";

// App-wide settings that admins can change, stored as key/value pairs.
const settingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed },
}, { timestamps: true });

export const Setting = mongoose.models.Setting || mongoose.model("Setting", settingSchema);

export const DEFAULT_DAILY_GOAL = 30;
export const DAILY_GOAL_MIN = 1;
export const DAILY_GOAL_MAX = 5000;
