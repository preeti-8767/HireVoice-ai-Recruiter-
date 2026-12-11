
const express = require("express");
const router = express.Router();

const Job = require("../models/Job");
router.use((req, res, next) => {
  if (!['POST', 'PUT'].includes(req.method)) return next();
  const b = req.body;
  for (const key of ['requiredSkills', 'responsibilities', 'qualifications']) {
    if (b[key] !== undefined && (!Array.isArray(b[key]) || b[key].some(s => typeof s !== 'string' || !s.trim()))) return res.status(400).json({ message: `${key} must be an array of non-empty strings.` });
    if (b[key]) b[key] = [...new Set(b[key].map(s => s.trim()))];
  }
  if (b.minExperience !== undefined && (!Number.isFinite(Number(b.minExperience)) || Number(b.minExperience) < 0)) return res.status(400).json({ message: 'Minimum experience must be non-negative.' });
  if (b.workMode !== undefined && !['Remote','Hybrid','On-site'].includes(b.workMode)) return res.status(400).json({ message: 'Invalid work arrangement.' });
  if (b.status !== undefined && !['Active','Closed'].includes(b.status)) return res.status(400).json({ message: 'Invalid job status.' });
  for (const key of ['title','description']) if (b[key] !== undefined && (typeof b[key] !== 'string' || !b[key].trim())) return res.status(400).json({ message: `${key} is required.` });
  next();
});

// Create a new job
router.post("/create", async (req, res) => {
  try {
    const {
      title,
      department,
      description,
      responsibilities,
      qualifications,
      requiredSkills,
      minExperience,
      location,
      workMode,
      salaryRange
    } = req.body;

    if (!title || !description) {
      return res.status(400).json({
        success: false,
        message: "Job title and description are required."
      });
    }

    const job = await Job.create({
      title,
      department: department || "",
      description,
      responsibilities: responsibilities || [],
      qualifications: qualifications || [],
      requiredSkills: requiredSkills || [],
      minExperience: Number(minExperience ?? 0),
      location: location || "",
      workMode: workMode || "Hybrid",
      salaryRange: salaryRange || ""
    });

    res.status(201).json({
      success: true,
      message: "Job created successfully.",
      job
    });

  } catch (error) {
    console.error("Job creation error:", error);

    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

// Get all jobs
router.get("/", async (req, res) => {
  try {
    const jobs = await Job.find().sort({ createdAt: -1 });

    res.json({
      success: true,
      total: jobs.length,
      jobs
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

// Get a single job
router.get("/:id", async (req, res) => {
  try {
    const job = await Job.findById(req.params.id);

    if (!job) {
      return res.status(404).json({
        success: false,
        message: "Job not found."
      });
    }

    res.json({
      success: true,
      job
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

// Update an existing job
router.put("/:id", async (req, res) => {
  try {
    const allowedFields = [
      "title",
      "department",
      "description",
      "responsibilities",
      "qualifications",
      "requiredSkills",
      "minExperience",
      "location",
      "workMode",
      "salaryRange",
      "status"
    ];

    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    if (updates.minExperience !== undefined) {
      updates.minExperience = Number(updates.minExperience);
    }

    const job = await Job.findByIdAndUpdate(
      req.params.id,
      updates,
      {
        new: true,
        runValidators: true
      }
    );

    if (!job) {
      return res.status(404).json({
        success: false,
        message: "Job not found."
      });
    }

    res.json({
      success: true,
      message: "Job updated successfully.",
      job
    });

  } catch (error) {
    console.error("Job update error:", error);

    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

module.exports = router;
