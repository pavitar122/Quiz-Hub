import mongoose from "mongoose";

// A Listen & Learn session a learner can come back to: one for each set of
// questions (a chapter, the full subject, ...), and its handwriting in a
// document per question, so a save only sends the page that was written on.
//
// `client` and `seq` name the open page and the number of its save. They keep a
// save that arrives late from replacing a newer one of the same page.

const key = {
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  catId: { type: String, required: true },
  set: { type: String, required: true }, // see setOf() in lib/listen-session.js
};
const stamp = { client: String, seq: Number, savedAt: Date };

const sessionSchema = new mongoose.Schema({
  ...key, ...stamp,
  type: String,
  idx: Number,        // chapter, when type is "sub"
  order: [String],    // question keys, for sets that are shuffled or can change
  at: String,         // key of the question on screen
  pos: Number,        // its place in the set, from 0
  total: Number,
  done: Boolean,      // reached the end
  revealed: [String], // questions whose answer is showing
  written: Number,    // how many questions have writing
});
sessionSchema.index({ userId: 1, catId: 1, set: 1 }, { unique: true });

const noteSchema = new mongoose.Schema({
  ...key, ...stamp,
  q: { type: String, required: true },
  strokes: [{ _id: false, c: String, p: String }], // see packStrokes()
});
noteSchema.index({ userId: 1, catId: 1, set: 1, q: 1 }, { unique: true });

export const ListenSession = mongoose.models.ListenSession || mongoose.model("ListenSession", sessionSchema);
export const ListenNote = mongoose.models.ListenNote || mongoose.model("ListenNote", noteSchema);
