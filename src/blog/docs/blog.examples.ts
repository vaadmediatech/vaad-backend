/** Swagger examples for the blog pages. */
export const blogExample = {
  _id: '6b2a1f0c9e1d4a3b2c1d0e9f',
  image: 'https://images.vaad.example/blog/lagos-billboards.jpg',
  headline: 'Where to advertise in Lagos this season',
  subHeadline: 'The junctions with the most traffic, and what they cost',
  category: 'Location & Visibility',
  tags: ['Trends & Insights', 'Campaigns'],
  body: 'Lagos traffic is changing...',
  views: 128,
  createdAt: '2026-12-10T09:00:00.000Z',
  updatedAt: '2026-12-18T08:30:00.000Z',
  __v: 0,
};

export const blogCommentExample = {
  _id: '6b2a20aa9e1d4a3b2c1d0f10',
  blog: blogExample._id,
  name: 'Ada Obi',
  email: 'ada@example.com',
  message: 'Very useful, thanks.',
  createdAt: '2026-12-18T10:00:00.000Z',
  updatedAt: '2026-12-18T10:00:00.000Z',
  __v: 0,
};

export const blogCommentWithReplyExample = {
  ...blogCommentExample,
  reply: {
    _id: '6b2a20ff9e1d4a3b2c1d0f11',
    name: 'VAAD Team',
    message: 'Glad it helped!',
    createdAt: '2026-12-18T11:00:00.000Z',
    updatedAt: '2026-12-18T11:00:00.000Z',
    __v: 0,
  },
};
