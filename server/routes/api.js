const express = require("express");
const { parseExecuteUrl } = require("../utils/parsing");
const {
  buildSuiteList,
  fetchSuitePoints,
  fetchSuiteTestCases,
  fetchSuiteRequirements,
  summarizeOutcomes,
} = require("../utils/ado");

const router = express.Router();

async function mapWithConcurrency(items, limit, mapper) {
  const results = new Array(items.length);
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await mapper(items[current], current);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

router.post("/scan", async (req, res, next) => {
  try {
    const { executeUrl, pat: requestPat } = req.body || {};
    if (!executeUrl || typeof executeUrl !== "string") {
      return res.status(400).json({ error: "executeUrl is required" });
    }

    const parsed = parseExecuteUrl(executeUrl);
    if (!parsed) {
      return res.status(400).json({ error: "Invalid execute URL" });
    }

    // Use PAT from request body, fallback to environment variable
    const pat = requestPat || process.env.ADO_PAT;
    if (!pat) {
      return res.status(400).json({ error: "Personal Access Token is required. Please provide a PAT." });
    }

    const suites = await buildSuiteList({ ...parsed, pat });

    const concurrency = Number(process.env.ADO_SUITE_CONCURRENCY || 4);
    const aggregates = await mapWithConcurrency(
      suites,
      Number.isFinite(concurrency) && concurrency > 0 ? concurrency : 4,
      async (suite) => {
        try {
          let points;
          const requirementInfo = await fetchSuiteRequirements({ ...parsed, pat, suiteId: suite.suiteId });

          if (requirementInfo?.isClosed) {
            return null;
          }

          const assignedTo = requirementInfo?.assignedTo || null;
          
          try {
            points = await fetchSuitePoints({ ...parsed, pat, suiteId: suite.suiteId });
          } catch (pointsError) {
            const status = pointsError?.response?.status;
            
            // 401 on points fetch means requirement-based suite - try test cases API
            if (status === 401) {
              points = await fetchSuiteTestCases({ ...parsed, pat, suiteId: suite.suiteId });
            } else {
              throw pointsError;
            }
          }
          
          const summary = summarizeOutcomes(points);

          if (summary.total === 0) {
            return null;
          }

          return {
            suiteId: suite.suiteId,
            suitePath: suite.suitePath,
            passed: summary.passed,
            failed: summary.failed,
            blocked: summary.blocked,
            na: summary.na,
            active: summary.active,
            total: summary.total,
            progress: summary.progress,
            assignedTo: assignedTo || "Unassigned",
            reviews: requirementInfo?.reviews || 0,
            criticalHighBugs: requirementInfo?.criticalHighBugs || 0,
            mediumLowBugs: requirementInfo?.mediumLowBugs || 0,
            error: null,
          };
        } catch (error) {
          const status = error?.response?.status;
          const azureMessage = error?.response?.data?.message || '';
          
          // Log detailed error for debugging
          console.error(`Suite ${suite.suiteId} (${suite.suitePath}) failed:`, {
            status,
            message: azureMessage,
            code: error.code,
          });
          
          const errorMsg = status
            ? `Error ${status}`
            : error.code === 'ECONNABORTED'
            ? 'Timeout'
            : 'Request failed';

          return {
            suiteId: suite.suiteId,
            suitePath: suite.suitePath,
            passed: 0,
            failed: 0,
            blocked: 0,
            na: 0,
            active: 0,
            total: 0,
            progress: 0,
            assignedTo: "Unassigned",
            reviews: 0,
            criticalHighBugs: 0,
            mediumLowBugs: 0,
            error: errorMsg,
          };
        }
      }
    );

    res.json(aggregates.filter(Boolean));
  } catch (error) {
    if (error && error.response && error.response.status) {
      const status = error.response.status;
      if ([401, 403, 404].includes(status)) {
        return res.status(status).json({ error: `ADO request failed with ${status}` });
      }
    }

    next(error);
  }
});

module.exports = router;
