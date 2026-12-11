
const express = require("express");
const router = express.Router();

const Candidate = require("../models/Candidate");
const multer = require("multer");
const pdfParse = require("pdf-parse");
const { hasSkill } = require("../lib/resume");
const { ensureInterview } = require("../lib/applications");
const Job = require("../models/Job");
const knownSkills = [
  "Python", "Java", "JavaScript",
  "HTML5", "CSS3", "HTML", "CSS",
  "Bootstrap", "React",
  "Node.js", "Express",
  "SQL", "MySQL", "MongoDB",
  "Machine Learning", "Deep Learning",
  "NLP", "RAG", "LangChain",
  "FastAPI", "Flask",
  "TensorFlow", "PyTorch",
  "scikit-learn", "Vector Databases",
  "JDBC", "Spring Boot",
  "Git", "GitHub",
  "OOP", "DBMS",
  "C", "C++"
];
// Store uploaded PDF temporarily in memory
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are allowed"));
    }
  }
});

// Upload PDF and extract resume text

// Upload PDF, extract details and save candidate in MongoDB

router.post("/extract", upload.array("resumes", 15), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please upload PDF resumes"
      });
    }

    const job = req.body.jobId ? await Job.findById(req.body.jobId) : null;
    if (req.body.jobId && (!job || job.status !== "Active")) return res.status(400).json({ message: "Select an active job." });
    const invitations = [];
    const results = [];
    const failed = [];

    



    // Process each uploaded resume
    for (const file of req.files) {
      try {
        const pdfData = await pdfParse(file.buffer);
        const resumeText = pdfData.text.trim();

        if (!resumeText) {
          failed.push({
            file: file.originalname,
            reason: "No readable text found"
          });
          continue;
        }

        const lines = resumeText
          .split("\n")
          .map(line => line.trim())
          .filter(line => line.length > 0);

        
const ignoredHeadings = [
  "contact", "profile", "summary", "education",
  "skills", "experience", "work experience",
  "professional experience", "personal information",
  "career objective", "projects", "certifications",
  "achievements", "technical skills"
];

const nameCandidates = lines
  .map(line => line.replace(/^[•\-|]+/, "").trim())
  .filter(line => {
    const words = line.split(/\s+/);

    return (
      words.length >= 2 &&
      words.length <= 4 &&
      words.every(word => /^[A-Za-z][A-Za-z.'-]*$/.test(word)) &&
      !ignoredHeadings.includes(line.toLowerCase())
    );
  });

// Prefer a name written in capital letters
const name =
  nameCandidates.find(line => line === line.toUpperCase()) ||
  nameCandidates[0] ||
  "Unknown";


        const emailMatch = resumeText.match(
          /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
        );

        if (!emailMatch) {
          failed.push({
            file: file.originalname,
            reason: "Email not found"
          });
          continue;
        }

        const email = emailMatch[0].toLowerCase();

        const phoneMatch = resumeText.match(
          /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/
        );

        const phone = phoneMatch
          ? phoneMatch[0].replace(/[\s-]/g, "")
          : "";

        const skills = knownSkills.filter(skill =>
          hasSkill(resumeText, skill)
        );

        
const experiencePatterns = [
  /(?:professional\s+)?experience\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*\+?\s*years?/i,

  /(\d+(?:\.\d+)?)\s*\+?\s*years?\s+(?:of\s+)?(?:professional\s+)?experience/i,

  /(\d+(?:\.\d+)?)\s*\+?\s*years?\s+(?:of\s+)?(?:work|industry)\s+experience/i
];

let experienceYears = 0;
const combinedExperience = resumeText.match(/(\d+)\s*years?\s*(\d+)\s*months?\s*(?:of\s+(?:professional\s+)?)?experience/i);
if (combinedExperience) experienceYears = Math.round((Number(combinedExperience[1]) + Number(combinedExperience[2])/12)*10)/10;

for (const pattern of (combinedExperience ? [] : experiencePatterns)) {
  const match = resumeText.match(pattern);

  if (match) {
    experienceYears = Number(match[1]);
    break;
  }
}

      const locationMatch = resumeText.match(
  /(?:current location|location|address)\s*[:\-]\s*([^\n]+)/i
);

let location = locationMatch
  ? locationMatch[1].trim()
  : "";

// Fallback: check the first few resume lines for a city and state
if (!location) {
  location = lines.slice(0, 6).map(line => line.match(/^([A-Za-z .-]+,\s*India)\b/i)?.[1]).find(Boolean) || "";
  location ||=  resumeText.match(/\b(Pune|Mumbai|Nashik|Nagpur|Delhi|Bengaluru|Bangalore|Hyderabad|Chennai|Kolkata|Noida|Gurugram)\s*,\s*(?:India|Maharashtra|Karnataka|Telangana|Tamil Nadu|West Bengal|Delhi)/i)?.[0] || "";
  const locationPattern =
    /\b(Pune|Mumbai|Nashik|Nagpur|Delhi|Bengaluru|Hyderabad|Chennai|Kolkata)\s*,\s*(Maharashtra|Karnataka|Telangana|Tamil Nadu|West Bengal|Delhi)\b/i;

  for (const line of lines.slice(0, 5)) {
    const match = line.match(locationPattern);

    if (match) {
      location = match[0].trim();
      break;
    }
  }
}

        const noticeMatch = resumeText.match(
          /Notice period:\s*([^\n]+)/i
        );

        const ctcMatch = resumeText.match(
          /Expected CTC:\s*([^\n]+)/i
        );

        const existingCandidate = await Candidate.findOne({ email });

        if (existingCandidate) {
          failed.push({
            file: file.originalname,
            email,
            reason: "Candidate already exists"
          });
          continue;
        }

        const candidate = new Candidate({
          name,
          email,
          phone,
          resumeText,
          skills,
          experienceYears,
          location,
          noticePeriod: noticeMatch ? noticeMatch[1].trim() : "",
          expectedCTC: ctcMatch ? ctcMatch[1].trim() : "",
          screeningScore: 0,
          status: "Pending"
        });

        const savedCandidate = await candidate.save();

        results.push(savedCandidate);
        if (job) invitations.push(await ensureInterview(savedCandidate, job));

      } catch (fileError) {
        failed.push({
          file: file.originalname,
          reason: fileError.message
        });
      }
    }

    res.status(201).json({
      success: true,
      message: "Resume upload process completed",
      totalUploaded: req.files.length,
      successful: results.length,
      unsuccessful: failed.length,
      invitations,
      candidates: results,
      failed
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

// Rank candidates according to job requirements
router.post("/rank", async (req, res) => {
  try {
    let { requiredSkills, minExperience } = req.body;

    // Validate job requirements
    if (!Array.isArray(requiredSkills) || requiredSkills.length === 0 || requiredSkills.some(s => typeof s !== "string" || !s.trim())) {
      return res.status(400).json({
        success: false,
        message: "Please provide required skills."
      });
    }

    requiredSkills = [...new Map(requiredSkills.map(s => [s.trim().toLowerCase(), s.trim()])).values()];
    const minimumExperience = Number(minExperience || 0);

    if (!Number.isFinite(minimumExperience) || minimumExperience < 0) {
      return res.status(400).json({
        success: false,
        message: "Minimum experience must be a valid non-negative number."
      });
    }

    // Get all candidates from MongoDB
    const candidates = await Candidate.find();

    if (candidates.length === 0) {
      return res.json({
        success: true,
        message: "No candidates found.",
        rankedCandidates: []
      });
    }

    // Normalize required skills
    const jobSkills = requiredSkills.map(skill =>
      skill.trim().toLowerCase()
    );

    const rankedCandidates = [];

    for (const candidate of candidates) {
      const candidateSkills = candidate.skills.map(skill =>
        skill.toLowerCase()
      );

      // Find matching and missing skills
      const matchedSkills = requiredSkills.filter(skill =>
        candidateSkills.includes(skill.trim().toLowerCase())
      );

      const missingSkills = requiredSkills.filter(skill =>
        !candidateSkills.includes(skill.trim().toLowerCase())
      );

      // Calculate skill match percentage
      const skillScore =
        (matchedSkills.length / jobSkills.length) * 100;

      // Calculate experience match percentage
      const experienceScore =
        minimumExperience > 0
          ? Math.min(
              (candidate.experienceYears / minimumExperience) * 100,
              100
            )
          : 100;

      // Calculate final score
      const finalScore =
        minimumExperience > 0
          ? Math.round(skillScore * 0.7 + experienceScore * 0.3)
          : Math.round(skillScore);

      // Save score and explanation
      candidate.screeningScore = finalScore;
      candidate.evaluation =
        `Matched skills: ${matchedSkills.join(", ") || "None"}. ` +
        `Missing skills: ${missingSkills.join(", ") || "None"}. ` +
        `Experience: ${candidate.experienceYears} years.`;

      await candidate.save();

      rankedCandidates.push({
        id: candidate._id,
        name: candidate.name,
        email: candidate.email,
        skills: candidate.skills,
        matchedSkills,
        missingSkills,
        experienceYears: candidate.experienceYears,
        skillScore: Math.round(skillScore),
        experienceScore: Math.round(experienceScore),
        screeningScore: finalScore,
        evaluation: candidate.evaluation
      });
    }

    // Highest-scoring candidate first
    rankedCandidates.sort(
      (a, b) => b.screeningScore - a.screeningScore
    );

    res.json({
      success: true,
      message: "Candidates ranked successfully.",
      totalCandidates: rankedCandidates.length,
      rankedCandidates
    });

  } catch (error) {
    console.error("Candidate ranking error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to rank candidates.",
      error: error.message
    });
  }
});

router.post("/update-skills", async (req, res) => {
  try {
    const candidates = await Candidate.find();

    for (const candidate of candidates) {
      const resumeText = candidate.resumeText.toLowerCase();

      candidate.skills = knownSkills.filter(skill =>
        hasSkill(resumeText, skill)
      );

      await candidate.save();
    }

    res.json({
      success: true,
      message: "Existing candidate skills updated successfully.",
      totalUpdated: candidates.length
    });

  } catch (error) {
    console.error("Skill update error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update candidate skills."
    });
  }
});
router.post("/update-location", async (req, res) => {
  try {
    const candidates = await Candidate.find();

    const locationPattern =
      /\b(Pune|Mumbai|Nashik|Nagpur|Delhi|Bengaluru|Hyderabad|Chennai|Kolkata)\s*,\s*(Maharashtra|Karnataka|Telangana|Tamil Nadu|West Bengal|Delhi)\b/i;

    let updated = 0;

    for (const candidate of candidates) {
      const locationMatch = candidate.resumeText.match(
        /(?:current location|location|address)\s*[:\-]\s*([^\n]+)/i
      );

      let location = locationMatch
        ? locationMatch[1].trim()
        : "";

      if (!location) {
        const lines = candidate.resumeText.split("\n");

        for (const line of lines.slice(0, 5)) {
          const match = line.match(locationPattern);

          if (match) {
            location = match[0].trim();
            break;
          }
        }
      }

      if (location) {
        candidate.location = location;
        await candidate.save();
        updated++;
      }
    }

    res.json({
      success: true,
      message: "Candidate locations updated.",
      totalUpdated: updated
    });

  } catch (error) {
    console.error("Location update error:", error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});
// Get all saved candidates
router.get("/", async (req, res) => {
  try {
    const candidates = await Candidate.find()
      .select("name email phone skills experienceYears location screeningScore status");

    res.json({
      success: true,
      total: candidates.length,
      candidates
    });

  } catch (error) {
    console.error("Fetch candidates error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch candidates."
    });
  }
});
module.exports = router;
