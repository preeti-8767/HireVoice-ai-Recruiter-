
const mongoose = require("mongoose");

const candidateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true
    },

    phone: {
      type: String,
      default: ""
    },

    resumeText: {
      type: String,
      default: ""
    },

    skills: {
      type: [String],
      default: []
    },

    experienceYears: {
      type: Number,
      default: 0
    },

    location: {
      type: String,
      default: ""
    },

    noticePeriod: {
      type: String,
      default: ""
    },

    expectedCTC: {
      type: String,
      default: ""
    },

    screeningScore: {
      type: Number,
      default: 0
    },

    status: {
      type: String,
      enum: ["Pending", "Shortlisted", "Rejected", "Interviewed"],
      default: "Pending"
    },

    evaluation: {
      type: String,
      default: ""
    }
  },
  {
    timestamps: true
  }
);

module.exports = require('../lib/store')(mongoose.model("Candidate", candidateSchema));
