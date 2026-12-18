/**
 * CampusDrive System Parameters (Problem 3)
 * All fixed hackathon rules live in this single config file
 * so they are easy to find, inspect, and update.
 */

module.exports = {
  PROBLEM_NUMBER: 3,
  PROJECT_NAME: 'CampusDrive',

  // Storage quota per tenant: 15 MB
  QUOTA_MB: 15,
  QUOTA_BYTES: 15 * 1024 * 1024,

  // Expiring share links: 10 minutes
  SHARE_LINK_EXPIRY_MINUTES: 10,

  // Maximum file versions kept per file (oldest auto-deleted)
  MAX_VERSIONS: 3,

  // Allowed file extensions (anything else is rejected)
  ALLOWED_EXTENSIONS: ['pdf', 'png', 'jpg', 'docx'],

  // Mapping from allowed extensions to valid MIME types
  ALLOWED_MIME_TYPES: {
    pdf: ['application/pdf'],
    png: ['image/png'],
    jpg: ['image/jpeg'],
    docx: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
  },
};
