function parseExecuteUrl(executeUrl) {
  try {
    const url = new URL(executeUrl);
    const segments = url.pathname.split("/").filter(Boolean);
    
    console.log('Parsing URL:', executeUrl);
    console.log('Pathname segments:', segments);
    console.log('Pathname:', url.pathname);
    
    if (segments.length < 3) {
      console.log('Not enough segments');
      return null;
    }

    const collection = segments[0];
    const project = segments[1];

    if (!url.pathname.includes("_testPlans/execute")) {
      console.log('Does not include _testPlans/execute');
      return null;
    }

    const planId = url.searchParams.get("planId");
    const suiteId = url.searchParams.get("suiteId");

    if (!planId || !suiteId) {
      console.log('Missing planId or suiteId:', { planId, suiteId });
      return null;
    }

    console.log('Parsed successfully:', { server: url.origin, collection, project, planId, suiteId });

    return {
      server: url.origin,
      collection,
      project,
      planId,
      suiteId,
    };
  } catch (error) {
    console.log('Parse error:', error.message);
    return null;
  }
}

module.exports = {
  parseExecuteUrl,
};
