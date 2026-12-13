import mongoose from "mongoose";
import { GROUPS } from "@/lib/subject-rules.mjs";

// A subject. The three categories have a collection each (see GROUPS), so the
// category is not a field here: it is the collection the subject is in.
const subjectSchema = new mongoose.Schema({
  _id: mongoose.Schema.Types.Mixed, // made by MongoDB, or typed in by hand
  id: { type: String },
  title: { type: String },
  description: { type: String },
  subcats: [{
    name: { type: String },
    questions: [{
      num: { type: Number },
      text: { type: String },
      options: [{ type: String }],
      correct: { type: Number },
      expl: { type: String },
    }]
  }]
}, {
  timestamps: true,
  // npm run db:setup makes the collections, with their rules and unique ids.
  autoCreate: false,
  autoIndex: false,
});

// { civil1: Model, civil2: Model, nontechnical: Model }
export const Subjects = Object.fromEntries(GROUPS.map((g) =>
  [g.id, mongoose.models[g.collection] || mongoose.model(g.collection, subjectSchema, g.collection)]));
