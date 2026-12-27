// Stands in for the helper that asks a drive: Q: does not answer, all others do.
if (/^q:/i.test(process.argv[2])) setTimeout(() => { }, 60000);
