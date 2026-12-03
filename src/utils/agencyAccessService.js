const Agency = require('../models/Agency');
const AgencyMember = require('../models/AgencyMember');
const AgencyAssignment = require('../models/AgencyAssignment');
const Complex = require('../models/Complex');
const mongoose = require('mongoose');
const fail = (statusCode, message) => { throw Object.assign(new Error(message), {statusCode}); };
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
const same = (a,b) => String(a) === String(b);
const handle = fn => async (req,res) => { try { await fn(req,res); } catch(e) { const status = e.statusCode || (e.code === 11000 ? 409 : e.name === 'ValidationError' || e.name === 'CastError' ? 400 : 500); if(status === 500) console.error(e); res.status(status).json({success:false,message:status === 500 ? 'Internal server error' : e.code === 11000 ? 'Record already exists or complex already assigned' : e.message}); } };
const memberships = async userId => AgencyMember.find({userId,isActive:true}).lean();
const agencyOwner = async (agencyId,userId) => {
 if(!id(String(agencyId))) fail(400,'Invalid agency ID');
 const agency = await Agency.findOne({_id:agencyId,ownerUserId:userId,isActive:true,verificationStatus:'verified'});
 if(!agency || !await AgencyMember.exists({agencyId,userId,memberRole:'owner',isActive:true})) fail(403,'Verified agency owner required');
 return agency;
};
const assignedComplexes = async userId => {
 const members = await memberships(userId);
 const agencies = await Agency.find({_id:{$in:members.map(m=>m.agencyId)},isActive:true,verificationStatus:'verified'}).lean();
 const now = new Date();
 const assignments = await AgencyAssignment.find({agencyId:{$in:agencies.map(a=>a._id)},status:'active',startDate:{$lte:now},endDate:{$gt:now},acceptedAt:{$ne:null},acceptedBy:{$ne:null}}).lean();
 const complexes = await Complex.find({_id:{$in:assignments.map(a=>a.complexId)},isActive:true,managementType:'agency'}).lean();
 return complexes.flatMap(c=>{const a=assignments.find(a=>same(a.complexId,c._id)&&same(a.ownerId,c.adminId)&&same(a._id,c.activeAgencyAssignmentId)); if(!a)return []; const member=members.find(m=>same(m.agencyId,a.agencyId)); const agency=agencies.find(x=>same(x._id,a.agencyId)); const owner=member.memberRole==='owner'&&same(agency.ownerUserId,userId); const permissions=Object.fromEntries(Object.entries(a.permissions||{}).map(([k,v])=>[k,v===true&&(owner||member.permissions.includes(k))])); return [{...c,agencyId:a.agencyId,assignmentId:a._id,permissions}];});
};
module.exports={fail,id,same,handle,memberships,agencyOwner,assignedComplexes};
