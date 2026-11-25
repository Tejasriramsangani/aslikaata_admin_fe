process.env.ASLIKAATA_LOCAL_WEB_RUNTIME = '1';
process.env.NEXT_PUBLIC_API_URL = 'http://localhost:4000/api/v1';
process.env.NEXT_PUBLIC_SOCKET_URL = 'http://localhost:4000';

const nextBin = require.resolve('next/dist/bin/next');
process.argv[1] = nextBin;
require(nextBin);
