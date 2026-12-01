/**
 * npm run check-companies
 * Fetches every board in config/companies.json and reports which ones work.
 * Use it after adding companies, or if your feed seems to be missing some.
 */
const { collectCompanyJobs } = require('../sources/companyBoards');

(async () => {
  const started = Date.now();
  const { jobs, reports } = await collectCompanyJobs();
  const ok = reports.filter((r) => r.ok).sort((a, b) => b.techJobs - a.techJobs);
  const failed = reports.filter((r) => !r.ok);

  console.log(`\n✅ ${ok.length} boards working (developer jobs / all postings):`);
  console.log(ok.map((r) => `   ${r.ats}/${r.board}: ${r.techJobs}/${r.totalPostings}`).join('\n'));
  if (failed.length) {
    console.log(`\n❌ ${failed.length} boards failed — check the name in config/companies.json:`);
    console.log(failed.map((r) => `   ${r.ats}/${r.board}: ${r.error}`).join('\n'));
  }
  console.log(`\n${jobs.length} developer jobs total in ${((Date.now() - started) / 1000).toFixed(1)}s\n`);
  process.exitCode = failed.length ? 1 : 0;
})();
