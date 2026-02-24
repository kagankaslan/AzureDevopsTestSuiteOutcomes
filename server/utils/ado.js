const axios = require("axios");

function createClient(pat) {
  const token = Buffer.from(`:${pat}`).toString("base64");
  return axios.create({
    headers: {
      Authorization: `Basic ${token}`,
    },
    timeout: 60000,
  });
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function retryRequest(fn, maxRetries = 3) {
  let lastError;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const status = error?.response?.status;
      
      // Don't retry 401/403/404
      if ([401, 403, 404].includes(status)) {
        throw error;
      }
      
      // Retry on 502/503/504, 429, or network errors
      if (status === 502 || status === 503 || status === 504 || status === 429 || !status) {
        const delay = Math.min(1000 * Math.pow(2, attempt), 8000);
        await sleep(delay);
        continue;
      }
      
      throw error;
    }
  }
  throw lastError;
}

async function fetchSuite(client, { server, collection, project, planId, suiteId }) {
  const url = `${server}/${collection}/${project}/_apis/testplan/Plans/${planId}/suites/${suiteId}?expand=Children&api-version=7.1`;
  const response = await retryRequest(() => client.get(url));
  const data = response.data || {};
  const children = Array.isArray(data.children) ? data.children : [];

  return {
    suiteId: data.id || Number(suiteId),
    name: data.name || `Suite ${suiteId}`,
    children,
  };
}

async function crawlSuiteTree(client, params, suiteId, parentPath) {
  const suite = await fetchSuite(client, { ...params, suiteId });
  const suitePath = parentPath ? `${parentPath} / ${suite.name}` : suite.name;

  let results = [{ suiteId: suite.suiteId, suitePath }];

  for (const child of suite.children) {
    const childId = child.id;
    if (!childId) {
      continue;
    }

    const childResults = await crawlSuiteTree(client, params, childId, suitePath);
    results = results.concat(childResults);
  }

  return results;
}

async function buildSuiteList({ server, collection, project, planId, suiteId, pat }) {
  const client = createClient(pat);
  return crawlSuiteTree(client, { server, collection, project, planId }, suiteId, "");
}

async function fetchSuitePoints({ server, collection, project, planId, suiteId, pat }) {
  const client = createClient(pat);
  const pageSize = 1000;
  
  // First request to get total count
  const firstUrl = `${server}/${collection}/${project}/_apis/test/Plans/${planId}/Suites/${suiteId}/points?$top=${pageSize}&$skip=0&api-version=7.1`;
  const firstResponse = await retryRequest(() => client.get(firstUrl));
  const firstData = firstResponse.data || {};
  const firstValues = Array.isArray(firstData.value) ? firstData.value : [];
  
  if (firstValues.length < pageSize) {
    return firstValues;
  }
  
  // For large suites, fetch remaining pages in parallel batches
  const batchSize = 3;
  let skip = pageSize;
  let allResults = [...firstValues];
  
  while (true) {
    const requests = [];
    for (let i = 0; i < batchSize; i++) {
      const currentSkip = skip + (i * pageSize);
      const url = `${server}/${collection}/${project}/_apis/test/Plans/${planId}/Suites/${suiteId}/points?$top=${pageSize}&$skip=${currentSkip}&api-version=7.1`;
      requests.push(retryRequest(() => client.get(url)));
    }
    
    const responses = await Promise.all(requests);
    let hasMore = false;
    
    for (const response of responses) {
      const data = response.data || {};
      const values = Array.isArray(data.value) ? data.value : [];
      allResults = allResults.concat(values);
      if (values.length === pageSize) {
        hasMore = true;
      }
    }
    
    if (!hasMore) {
      break;
    }
    
    skip += batchSize * pageSize;
  }
  
  return allResults;
}

async function fetchSuiteTestCases({ server, collection, project, planId, suiteId, pat }) {
  const client = createClient(pat);
  const url = `${server}/${collection}/${project}/_apis/test/Plans/${planId}/Suites/${suiteId}/testcases?api-version=7.1`;
  const response = await retryRequest(() => client.get(url));
  const data = response.data || {};
  const testCases = Array.isArray(data.value) ? data.value : [];
  
  // Transform test cases to match test points structure
  return testCases.map(tc => ({
    outcome: tc.pointAssignments?.[0]?.results?.[0]?.outcome || tc.lastResultOutcome || 'Active'
  }));
}

async function fetchLinkedWorkItems({ server, collection, project, requirementId, pat }) {
  const client = createClient(pat);
  
  try {
    const workItemUrl = `${server}/${collection}/_apis/wit/workitems/${requirementId}?$expand=Relations&api-version=7.1`;
    const workItemResponse = await retryRequest(() => client.get(workItemUrl));
    const workItemData = workItemResponse.data || {};
    const relations = workItemData.relations || [];
    
    // Extract unique work item IDs from relations
    const workItemIds = new Set();
    for (const relation of relations) {
      if (relation.url) {
        const match = relation.url.match(/workItems\/(\d+)$/i);
        if (match) {
          const linkedId = parseInt(match[1], 10);
          if (linkedId !== requirementId) {
            workItemIds.add(linkedId);
          }
        }
      }
    }
    
    let reviews = 0;
    let criticalHighBugs = 0;
    let mediumLowBugs = 0;
    
    if (workItemIds.size === 0) {
      return { reviews: 0, criticalHighBugs: 0, mediumLowBugs: 0 };
    }
    
    // Fetch details for all linked items in batches
    const idsArray = Array.from(workItemIds);
    const batchSize = 200;
    
    for (let i = 0; i < idsArray.length; i += batchSize) {
      const batch = idsArray.slice(i, i + batchSize);
      const fieldsUrl = `${server}/${collection}/${project}/_apis/wit/workitems?ids=${batch.join(',')}&fields=System.WorkItemType,Microsoft.VSTS.Common.Severity,System.State&api-version=7.1`;
      
      try {
        const fieldsResponse = await retryRequest(() => client.get(fieldsUrl));
        const workItems = fieldsResponse.data?.value || [];
        
        for (const item of workItems) {
          const fields = item.fields || {};
          const workItemType = fields['System.WorkItemType'] || '';
          const state = fields['System.State'] || '';
          
          if (state.toLowerCase() === 'closed') continue;
          
          if (workItemType === 'Review') {
            reviews++;
          } else if (workItemType === 'Bug') {
            const severity = fields['Microsoft.VSTS.Common.Severity'] || '';
            if (severity === '1 - Critical' || severity === '2 - High') {
              criticalHighBugs++;
            } else {
              mediumLowBugs++;
            }
          }
        }
      } catch (batchError) {
        console.error(`Error fetching linked items for requirement ${requirementId}:`, batchError.message);
      }
    }
    
    return { reviews, criticalHighBugs, mediumLowBugs };
  } catch (error) {
    console.error(`Error fetching linked items for requirement ${requirementId}:`, error.message);
    return { reviews: 0, criticalHighBugs: 0, mediumLowBugs: 0 };
  }
}

async function fetchSuiteRequirements({ server, collection, project, planId, suiteId, pat }) {
  const client = createClient(pat);
  
  try {
    // First, get the suite details to find requirement IDs
    const suiteUrl = `${server}/${collection}/${project}/_apis/testplan/Plans/${planId}/Suites/${suiteId}?api-version=7.1`;
    const suiteResponse = await retryRequest(() => client.get(suiteUrl));
    const suiteData = suiteResponse.data || {};
    
    // Check if this is a requirement-based suite
    const requirementId = suiteData.requirementId;
    
    if (!requirementId) {
      return null;
    }
    
    // Fetch the requirement work item details
    const workItemUrl = `${server}/${collection}/_apis/wit/workitems/${requirementId}?fields=System.AssignedTo,System.State&api-version=7.1`;
    const workItemResponse = await retryRequest(() => client.get(workItemUrl));
    const workItemData = workItemResponse.data || {};
    const fields = workItemData.fields || {};

    // Extract assigned to and state information
    const assignedToField = fields["System.AssignedTo"];
    const assignedTo = assignedToField && assignedToField.displayName
      ? assignedToField.displayName
      : null;
    const requirementState = fields["System.State"] || null;

    // Fetch linked work items
    const linkedItems = await fetchLinkedWorkItems({ server, collection, project, requirementId, pat });

    return {
      requirementId,
      assignedTo,
      requirementState,
      isClosed: typeof requirementState === "string" && requirementState.toLowerCase() === "closed",
      reviews: linkedItems.reviews,
      criticalHighBugs: linkedItems.criticalHighBugs,
      mediumLowBugs: linkedItems.mediumLowBugs,
    };
  } catch (error) {
    // If requirement fetch fails, return null (not all suites have requirements)
    return null;
  }
}

function summarizeOutcomes(points) {
  const summary = {
    passed: 0,
    failed: 0,
    blocked: 0,
    na: 0,
    active: 0,
  };

  for (const point of points) {
    const outcome = (point.outcome || "").toLowerCase();
    if (outcome === "passed") {
      summary.passed += 1;
    } else if (outcome === "failed") {
      summary.failed += 1;
    } else if (outcome === "blocked") {
      summary.blocked += 1;
    } else if (outcome === "notapplicable" || outcome === "n/a" || outcome === "na") {
      summary.na += 1;
    } else {
      summary.active += 1;
    }
  }

  summary.total = summary.passed + summary.failed + summary.blocked + summary.na + summary.active;

  const denominator = summary.total - summary.na;
  summary.progress = denominator > 0 ? (summary.passed + summary.failed) / denominator : 0;

  return summary;
}

module.exports = {
  buildSuiteList,
  fetchSuitePoints,
  fetchSuiteTestCases,
  fetchSuiteRequirements,
  summarizeOutcomes,
};
