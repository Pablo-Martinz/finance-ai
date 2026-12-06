const { z } = require('zod');

const uuid = z.string().uuid();
const money = z.coerce.number().finite().nonnegative();
const positiveMoney = z.coerce.number().finite().positive();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function validate(schema, source = 'body') {
  return (req, res, next) => {
    try {
      req[source] = schema.parse(req[source]);
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = { z, uuid, money, positiveMoney, date, validate };
