const integer=(name,fallback,min,max)=>{const raw=process.env[name];const value=raw===undefined||raw===""?fallback:Number(raw);if(!Number.isSafeInteger(value)||value<min||value>max)throw new Error(name+" must be an integer between "+min+" and "+max);return value;};
export const limits=Object.freeze({
maxUploadBytes:integer("FILEFLOW_MAX_UPLOAD_BYTES",32*1024*1024,1,256*1024*1024),
maxBatchFiles:integer("FILEFLOW_MAX_BATCH_FILES",5,1,20),
maxBatchBytes:integer("FILEFLOW_MAX_BATCH_BYTES",64*1024*1024,1,512*1024*1024),
perUserConcurrentJobs:integer("FILEFLOW_PER_USER_CONCURRENT",2,1,10),
globalConcurrentJobs:integer("FILEFLOW_GLOBAL_CONCURRENT",4,1,32),
maxConcurrentUploads:integer("FILEFLOW_MAX_CONCURRENT_UPLOADS",4,1,16),
maxQueuedJobs:integer("FILEFLOW_MAX_QUEUED",16,1,256),
queueWaitTimeoutMs:integer("FILEFLOW_QUEUE_WAIT_TIMEOUT_MS",30000,1000,300000),
cpuConcurrentJobs:integer("FILEFLOW_CPU_CONCURRENT",2,1,16),
minFreeMemoryBytes:integer("FILEFLOW_MIN_FREE_MEMORY_BYTES",96*1024*1024,16*1024*1024,4*1024*1024*1024),
maxRssBytes:integer("FILEFLOW_MAX_RSS_BYTES",384*1024*1024,64*1024*1024,8*1024*1024*1024),
processingTimeoutMs:integer("FILEFLOW_JOB_TIMEOUT_MS",120000,1000,30*60*1000),
resultTtlSeconds:integer("FILEFLOW_RESULT_TTL_SECONDS",900,60,86400),
tempRoot:process.env.FILEFLOW_TEMP_ROOT||undefined
});