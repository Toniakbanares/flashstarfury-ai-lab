ALTER TABLE public.generations ADD COLUMN video_url text;

CREATE OR REPLACE FUNCTION public.admin_generation_history(_limit integer DEFAULT 100, _offset integer DEFAULT 0)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  prompt text,
  image_url text,
  video_url text,
  result_text text,
  tool_type text,
  created_at timestamptz,
  author_name text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  RETURN QUERY
    SELECT g.id, g.user_id, g.prompt, g.image_url, g.video_url, g.result_text,
           g.tool_type, g.created_at, p.display_name
    FROM public.generations g
    LEFT JOIN public.profiles p ON p.user_id = g.user_id
    ORDER BY g.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(_limit, 100), 1), 200)
    OFFSET GREATEST(COALESCE(_offset, 0), 0);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_generation_history(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_generation_history(integer, integer) TO authenticated, service_role;

CREATE POLICY "Users and admins read generated videos"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'generated-videos'
  AND ((storage.foldername(name))[1] = auth.uid()::text OR public.has_role(auth.uid(), 'admin'))
);

CREATE POLICY "Users upload own generated videos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'generated-videos' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Users and admins delete generated videos"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'generated-videos'
  AND ((storage.foldername(name))[1] = auth.uid()::text OR public.has_role(auth.uid(), 'admin'))
);