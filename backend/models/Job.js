
const mongoose = require("mongoose");

const jobSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true
    },

    department: {
      type: String,
      default: "",
      trim: true
    },

    description: {
      type: String,
      required: true
    },

    responsibilities: {
      type: [String],
      default: []
    },

    qualifications: {
      type: [String],
      default: []
    },

    requiredSkills: {
      type: [String],
      default: []
    },

    minExperience: {
      type: Number,
      min: 0,
      default: 0
    },

    location: {
      type: String,
      default: ""
    },

    workMode: {
      type: String,
      enum: ["Remote", "Hybrid", "On-site"],
      default: "Hybrid"
    },

    salaryRange: {
      type: String,
      default: ""
    },

    status: {
      type: String,
      enum: ["Active", "Closed"],
      default: "Active"
    }
  },
  { timestamps: true }
);

module.exports = require('../lib/store')(mongoose.model("Job", jobSchema));
