-- Chat delete options: Delete Chat (per user) + Delete Message/Media (For Me & For Everyone)
ALTER TABLE public.chat_threads
  ADD COLUMN IF NOT EXISTS deleted_by_publisher boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_by_subscriber boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS publisher_cleared_at timestamptz,
  ADD COLUMN IF NOT EXISTS subscriber_cleared_at timestamptz;

ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS deleted_for_everyone boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_for_everyone_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_for_user_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

DROP POLICY IF EXISTS "Participants update thread messages for deletion" ON public.chat_messages;
CREATE POLICY "Participants update thread messages for deletion"
  ON public.chat_messages
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_threads t
      WHERE t.id = chat_messages.thread_id
        AND (t.publisher_id = auth.uid() OR t.subscriber_id = auth.uid() OR public.current_user_role() = 'admin'::public.user_role)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.chat_threads t
      WHERE t.id = chat_messages.thread_id
        AND (t.publisher_id = auth.uid() OR t.subscriber_id = auth.uid() OR public.current_user_role() = 'admin'::public.user_role)
    )
  );

DROP POLICY IF EXISTS "Publisher deletes own chat media" ON storage.objects;
CREATE POLICY "Publisher deletes own chat media"
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'chat-media'
    AND EXISTS (
      SELECT 1 FROM public.chat_threads t
      WHERE t.id::text = (storage.foldername(name))[1]
        AND (t.publisher_id = auth.uid() OR public.current_user_role() = 'admin'::public.user_role)
    )
  );
