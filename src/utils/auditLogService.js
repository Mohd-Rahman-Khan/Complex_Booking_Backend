const AuditLog = require('../models/AuditLog');
module.exports = async function audit(req, action, resource, extra={}) {
 try { await AuditLog.create({actorId:req.user.userId,actorRole:req.user.role,action,resourceType:resource,...extra}); } catch(e) { console.error('Audit write failed:',e.message); }
};
