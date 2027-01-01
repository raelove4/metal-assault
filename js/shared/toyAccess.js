// Same route surface in the Toy adapter and the service. Role writes stay under /api/toy.
const paths=/^\/api\/(?:world-time|mode-goals|presence|friends|party|players\/acc_[a-f0-9]{16}|account\/vehicle-course|shop\/wishes|purchases|profile\/sync|matches\/srv_[a-f0-9-]{36})$/;
export const toyPath=path=>paths.test(path);
