
const mongoose = require("mongoose");

const interviewPhases = [
  "Professional Etiquette",
  "Personal Logistics",
  "Technical Skills",
  "Ownership & Execution",
  "Collaboration & Feedback",
  "Career & Role Fit"
];

const interviewSchema = new mongoose.Schema(
  {
    candidateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Candidate",
      required: true
    },

    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Job",
      required: true
    },

    interviewMode: {
      type: String,
      enum: ["Browser", "Phone"],
      required: true
    },

    // Interview scheduling
    scheduledAt: {
      type: Date,
      default: null
    },

    durationMinutes: {
      type: Number,
      min: 10,
      max: 180,
      default: 30
    },

    timezone: {
      type: String,
      default: "Asia/Kolkata"
    },

    scheduledBy: {
      type: String,
      default: "HR"
    },

    // Main interview status
    status: {
      type: String,
      enum: [
        "Scheduled",
        "In Progress",
        "Completed",
        "Flagged for Review",
        "Failed",
        "Cancelled"
      ],
      default: "Scheduled"
    },

    currentPhase: {
      type: String,
      enum: [...interviewPhases, "Completed"],
      default: "Professional Etiquette"
    },

    // Candidate permissions
    consentGiven: {
      type: Boolean,
      default: false
    },

    recordingConsent: {
      type: Boolean,
      default: false
    },

    cameraConsent: {
      type: Boolean,
      default: false
    },

    monitoringConsent: {
      type: Boolean,
      default: false
    },

    // Monitoring information
    monitoring: {
      status: {
        type: String,
        enum: [
          "Not Started",
          "Active",
          "Paused",
          "Stopped",
          "Flagged"
        ],
        default: "Not Started"
      },

      startedAt: {
        type: Date,
        default: null
      },

      stoppedAt: {
        type: Date,
        default: null
      },

      warningCount: {
        type: Number,
        min: 0,
        max: 3,
        default: 0
      },

      maximumWarnings: {
        type: Number,
        default: 3
      },

      sessionTerminated: {
        type: Boolean,
        default: false
      },

      terminationReason: {
        type: String,
        default: ""
      }
    },
    // One initial camera snapshot for the browser interview
    initialSnapshot: {
      referenceReady: { type: Boolean, default: false },
      descriptor: { type: [Number], default: undefined, select: false },
      image: {
        type: Buffer,
        select: false
      },
      contentType: {
        type: String,
        enum: ["image/jpeg", "image/png"],
        default: "image/jpeg"
      },
      capturedAt: {
        type: Date,
        default: null
      }
    },
    // Timestamped monitoring events
    securityEvents: [
      {
        eventType: {
          type: String,
          enum: [
            "CAMERA_UNAVAILABLE",
            "CAMERA_INTERRUPTED",
            "FACE_NOT_DETECTED",
            "FACE_MISMATCH",
            "PHONE_DETECTED",
            "MULTIPLE_FACES",
            "TAB_HIDDEN",
            "WINDOW_BLUR",
            "MONITORING_INTERRUPTED",
            "OTHER",
            "FACE_DETECTION_UNAVAILABLE"
          ],
          required: true
        },

        description: {
          type: String,
          default: ""
        },
        eventId: { type: String, default: '' },

        severity: {
          type: String,
          enum: ["INFO", "WARNING", "CRITICAL"],
          default: "WARNING"
        },

        warningIssued: {
          type: Boolean,
          default: false
        },

        timestamp: {
          type: Date,
          default: Date.now
        }
      }
    ],
    submittedAutomatically: { type: Boolean, default: false },
    completionReason: { type: String, default: '' },
    draftAnswer: { type: String, default: '' },
    draftPhase: { type: String, default: '' },
    callSid: { type: String, default: "" },
    callStatus: { type: String, default: "" },
    audioContentType: { type: String, default: "" },
    evaluationProvider: { type: String, default: "ollama" },
    // HR review workflow
    reviewStatus: {
      type: String,
      enum: [
        "Not Required",
        "Pending Review",
        "Under Review",
        "Reviewed"
      ],
      default: "Not Required"
    },

    hrDecision: {
      type: String,
      enum: [
        "Pending",
        "Selected",
        "Rejected",
        "On Hold",
        "Resume Interview"
      ],
      default: "Pending"
    },

    hrNotes: {
      type: String,
      default: ""
    },

    reviewedAt: {
      type: Date,
      default: null
    },

    // Candidate logistics
    logistics: {
      location: {
        type: String,
        default: ""
      },

      workMode: {
        type: String,
        enum: ["Remote", "Hybrid", "On-site", "Not Specified"],
        default: "Not Specified"
      },

      noticePeriod: {
        type: String,
        default: ""
      },

      expectedCTC: {
        type: String,
        default: ""
      },

      availabilityConfirmed: {
        type: Boolean,
        default: false
      }
    },

    // Interview questions
    questions: [
      {
        phase: {
          type: String,
          enum: interviewPhases,
          default: "Technical Skills"
        },

        question: {
          type: String,
          required: true
        },

        category: {
          type: String,
          default: ""
        },

        askedAt: {
          type: Date,
          default: Date.now
        }
      }
    ],

    // Candidate answers and evaluation
    answers: [
      {
        phase: {
          type: String,
          enum: interviewPhases,
          default: "Technical Skills"
        },

        question: {
          type: String,
          required: true
        },

        answer: {
          type: String,
          required: true
        },

        relevance: {
          type: String,
          enum: [
            "Relevant",
            "Partially Relevant",
            "Irrelevant"
          ],
          default: "Irrelevant"
        },

        correctness: {
          type: String,
          enum: [
            "Correct",
            "Partially Correct",
            "Incorrect",
            "Not Applicable"
          ],
          default: "Not Applicable"
        },

        score: {
          type: Number,
          min: 0,
          max: 10,
          default: 0
        },

        feedback: {
          type: String,
          default: ""
        },

        evidence: {
          type: String,
          default: ""
        },

        attempt: {
          type: Number,
          default: 1
        },

        evaluatedAt: {
          type: Date,
          default: Date.now
        }
      }
    ],

    // Full interview transcript
    transcript: [
      {
        speaker: {
          type: String,
          enum: ["AI", "Candidate"]
        },

        message: {
          type: String,
          default: ""
        },

        timestamp: {
          type: Date,
          default: Date.now
        }
      }
    ],

    // Phase-wise evaluation
    phaseEvaluations: [
      {
        phase: {
          type: String,
          enum: interviewPhases,
          required: true
        },

        score: {
          type: Number,
          min: 0,
          max: 10,
          default: 0
        },

        summary: {
          type: String,
          default: ""
        },

        strengths: {
          type: [String],
          default: []
        },

        concerns: {
          type: [String],
          default: []
        }
      }
    ],

    // Final AI evaluation
    evaluation: {
      technicalScore: {
        type: Number,
        min: 0,
        max: 10,
        default: 0
      },

      communicationScore: {
        type: Number,
        min: 0,
        max: 10,
        default: 0
      },

      problemSolvingScore: {
        type: Number,
        min: 0,
        max: 10,
        default: 0
      },

      behavioralScore: {
        type: Number,
        min: 0,
        max: 10,
        default: 0
      },

      overallScore: {
        type: Number,
        min: 0,
        max: 10,
        default: 0
      },

      summary: {
        type: String,
        default: ""
      },

      strengths: {
        type: [String],
        default: []
      },

      concerns: {
        type: [String],
        default: []
      },

      recommendation: {
        type: String,
        enum: [
          "Strong Match",
          "Potential Match",
          "Not Recommended",
          "Pending"
        ],
        default: "Pending"
      }
    },

    startedAt: {
      type: Date,
      default: null
    },

    completedAt: {
      type: Date,
      default: null
    },

    endedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

module.exports = require('../lib/store')(mongoose.model("Interview", interviewSchema));
